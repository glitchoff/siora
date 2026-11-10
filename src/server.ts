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
import { claimDueSchedules, insertRun, rescheduleAll, type ScheduledRunMessage } from "#/lib/schedules/scheduler.ts";
import { runSchedule } from "#/lib/schedules/run.ts";
import { getBindings } from "#/lib/bindings.ts";

export { ChatGeneration, Sandbox };
export { S3Gateway } from "@cloudflare/sandbox";

export default {
  async fetch(request: Request, opts?: unknown): Promise<Response> {
    const url = new URL(request.url);

    // One canonical origin. `www.sioralabs.com` resolves and serves the full
    // app, which means a visitor who signs in on www has a cookie that the apex
    // does not share — and OAuth callbacks registered for `sioralabs.com` do not
    // match a www visit. Send www to the apex before anything else runs, so
    // there is exactly one origin for sessions, storage and redirect URLs.
    if (url.hostname === 'www.sioralabs.com') {
      url.hostname = 'sioralabs.com'
      return Response.redirect(url.toString(), 308)
    }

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
      // Exact next-run for every enabled schedule. Deliberately runs even when
      // nothing was due and even if the enqueue below fails: `computeNextRunAt`
      // is wall-clock anchored, so rescheduling inside the claim can resolve
      // back to the instant that just ran. Doing it here, every tick, is what
      // converges a schedule whose queue message never reported back.
      const rescheduled = await rescheduleAll();
      if (messages.length === 0) return;
      const env = await getBindings();
      const queue = env.SCHEDULED_AGENTS_QUEUE;
      if (!queue) {
        // The claim already advanced these rows by an hour, so they are not
        // lost — but the runs will not happen. Loud, because this is a
        // misconfiguration, not a transient failure.
        console.error("[scheduled] SCHEDULED_AGENTS_QUEUE binding missing — claimed runs dropped");
        return;
      }
      await queue.sendBatch(messages.map((m) => ({ body: m })));
      console.log("[scheduled] enqueued", messages.length, "rescheduled", rescheduled);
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