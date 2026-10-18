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
        // Reserve the flat 1-credit surcharge up front (balance −1). The model
        // cost is billed separately by the normal pipeline inside the run.
        const reserved = await reserveScheduledFee(m.userId, m.threadId);
        if (!reserved) {
          // Can't cover the surcharge — skip the run, no charge, note it.
          await insertRun(m.scheduleId, new Date(m.scheduledFor), "skipped", "insufficient credits for scheduled fee");
          message.ack();
          continue;
        }
        const outcome = await dispatchRun(m);
        if (outcome === "done") {
          // Success — the reserved 1 credit is the charge; nothing to refund.
          await insertRun(m.scheduleId, new Date(m.scheduledFor), "done", null, m.threadId, 1);
          message.ack();
        } else {
          // Failed/stopped — refund the surcharge and hold the schedule.
          await refundScheduledFee(m.userId, m.threadId);
          await insertRun(m.scheduleId, new Date(m.scheduledFor), "failed", outcome, m.threadId, 0);
          await holdSchedule(m.scheduleId);
          message.ack();
        }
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
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`start-scheduled returned ${res.status}: ${text}`);
  }
  const data = (await res.json().catch(() => ({}))) as { status?: string };
  return data.status ?? "done";
}