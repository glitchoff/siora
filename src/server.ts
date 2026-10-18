/**
 * Custom server entry — TanStack Start handler + WebSocket routing + DO export.
 *
 * WebSocket upgrades for /api/chat/ws are routed to the ChatGeneration DO
 * (named by threadId) before the TanStack handler sees them (TanStack cannot
 * handle upgrades).
 */
import handler from "@tanstack/react-start/server-entry";
import { ChatGeneration } from "#/lib/chat/chat-generation.ts";
import { Sandbox } from "#/lib/sandbox/cf-sandbox.ts";
import { claimDueSchedules, insertRun, holdSchedule, type ScheduledRunMessage } from "#/lib/schedules/scheduler.ts";
import { reserveScheduledFee, refundScheduledFee } from "#/lib/schedules/billing.ts";
import { resolveAction } from "#/lib/schedules/actions.ts";
import type { ScheduleAction } from "#/lib/schedules/service";
import { getBindings } from "#/lib/bindings.ts";

export { ChatGeneration, Sandbox };
export { S3Gateway } from "@cloudflare/sandbox";

export default {
  async fetch(request: Request, opts?: unknown): Promise<Response> {
    const url = new URL(request.url);

    if (request.headers.get("Upgrade") === "websocket" && url.pathname === "/api/chat/ws") {
      const threadId = url.searchParams.get("threadId");
      console.log("[ws-upgrade] path=", url.pathname, "threadId=", threadId);
      if (!threadId) {
        return new Response("Missing threadId", { status: 400 });
      }
      const binding = await getChatGenerationBinding();
      if (!binding) {
        console.error("[ws-upgrade] CHAT_GENERATION binding missing");
        return new Response("CHAT_GENERATION binding missing", { status: 500 });
      }
      const stub = binding.get(binding.idFromName(threadId));
      console.log("[ws-upgrade] routing to DO by threadId=", threadId);
      return stub.fetch(request);
    }

    return handler.fetch(request, opts as never);
  },

  /**
   * Hourly cron — claim due schedules and enqueue one message per due schedule
   * for the queue consumer to run. Atomic claim (UPDATE … RETURNING *) makes a
   * concurrent sweep a no-op for the same rows.
   */
  async scheduled(controller: ScheduledController): Promise<void> {
    console.log("[scheduled] cron tick", controller.cron);
    try {
      const messages = await claimDueSchedules();
      if (messages.length === 0) return;
      const env = await getBindings();
      const queue = env.SCHEDULED_AGENTS_QUEUE;
      if (!queue) {
        console.error("[scheduled] SCHEDULED_AGENTS_QUEUE binding missing");
        return;
      }
      await queue.sendBatch(messages.map((m) => ({ body: m })));
      console.log("[scheduled] enqueued", messages.length);
    } catch (error) {
      console.error("[scheduled] sweep failed", error);
    }
  },

  /**
   * Queue consumer — run each scheduled agent turn headlessly via the DO's
   * /start-scheduled entry, then record the ledger row (idempotent).
   */
  async queue(batch: MessageBatch<ScheduledRunMessage>, _env: Env): Promise<void> {
    for (const message of batch.messages) {
      const m = message.body;
      console.log("[queue] run", m.scheduleId, m.agentId);
      try {
        const ok = await insertRun(m.scheduleId, new Date(m.scheduledFor), "queued");
        if (!ok) {
          // Duplicate (idempotency) — ack and skip.
          message.ack();
          continue;
        }
        await runSchedule(m);
        message.ack();
      } catch (error) {
        console.error("[queue] run failed", m.scheduleId, error);
        message.retry();
      }
    }
  },
};

async function getChatGenerationBinding(): Promise<DurableObjectNamespace | null> {
  try {
    const mod = await import(/* @vite-ignore */ "cloudflare:workers");
    return ((mod.env as unknown as Env).CHAT_GENERATION as DurableObjectNamespace) ?? null;
  } catch {
    return null;
  }
}

/** Dispatch one scheduled run to the ChatGeneration DO headless entry. */
async function dispatchRun(m: ScheduledRunMessage): Promise<string> {
  const binding = await getChatGenerationBinding();
  if (!binding) {
    throw new Error("CHAT_GENERATION binding missing");
  }
  const stub = binding.get(binding.idFromName(m.threadId));
  const res = await stub.fetch("https://chat-generate.internal/start-scheduled", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      userId: m.userId,
      threadId: m.threadId,
      agentId: m.agentId,
      action: m.action,
      inputs: m.inputs,
      model: m.model ?? undefined,
      isNew: m.isNew,
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`start-scheduled returned ${res.status}: ${text}`);
  }
  const data = (await res.json().catch(() => ({}))) as { status?: string };
  return data.status ?? "done";
}

/**
 * Run one scheduled schedule end-to-end: resolve the action handler, let it
 * fetch/skip/chunk, reserve the flat 1-credit surcharge, dispatch one headless
 * turn per chunk, then settle (done = charged; failed/skipped = refund + hold).
 * Model usage is billed normally inside each turn.
 */
async function runSchedule(m: ScheduledRunMessage): Promise<void> {
  const action = m.action as ScheduleAction | undefined;
  if (!action) {
    await insertRun(m.scheduleId, new Date(m.scheduledFor), "failed", "missing action");
    await holdSchedule(m.scheduleId);
    return;
  }

  const handler = resolveAction(m.agentId, action);
  if (!handler) {
    await insertRun(m.scheduleId, new Date(m.scheduledFor), "failed", `unsupported action ${action.type}`);
    await holdSchedule(m.scheduleId);
    return;
  }

  // Handler owns deterministic work (fetch → skip-if-empty → chunk).
  const { skip, skipReason, turns } = await handler({
    userId: m.userId,
    action,
    inputs: m.inputs,
  });
  if (skip) {
    await insertRun(m.scheduleId, new Date(m.scheduledFor), "skipped", skipReason ?? "nothing to do");
    return; // no surcharge, no model calls
  }

  // Reserve the flat 1-credit surcharge up front (balance −1). The model cost
  // is billed separately inside each turn's normal pipeline.
  const reserved = await reserveScheduledFee(m.userId, m.threadId);
  if (!reserved) {
    await insertRun(m.scheduleId, new Date(m.scheduledFor), "skipped", "insufficient credits for scheduled fee");
    return;
  }

  // Dispatch one headless turn per chunk. Any failure → refund + hold.
  // Memory-off (fresh thread): each chunk is isolated in its own `-cN`
  // thread. Memory-on: all chunks share the persistent schedule thread, with
  // only the first chunk creating it (isNew) so later chunks append + load
  // history. TICKET-053.
  for (const turn of turns) {
    const chunkThreadId = m.keepHistory
      ? m.threadId
      : turns.length > 1
        ? `${m.threadId}-c${turn.chunkIndex}`
        : m.threadId;
    const isNew = m.keepHistory ? turn.chunkIndex === 0 && m.isNew : m.isNew;
    const outcome = await dispatchRun({
      ...m,
      threadId: chunkThreadId,
      isNew,
      action: { type: "prompt", prompt: turn.content } as ScheduleAction,
    });
    if (outcome !== "done") {
      await refundScheduledFee(m.userId, m.threadId);
      await insertRun(m.scheduleId, new Date(m.scheduledFor), "failed", outcome, chunkThreadId, 0);
      await holdSchedule(m.scheduleId);
      return;
    }
  }

  // All chunks done — the reserved 1 credit is the charge.
  await insertRun(m.scheduleId, new Date(m.scheduledFor), "done", null, m.threadId, 1);
}