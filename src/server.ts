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
};

async function getChatGenerationBinding(): Promise<DurableObjectNamespace | null> {
  try {
    const mod = await import(/* @vite-ignore */ "cloudflare:workers");
    return ((mod.env as unknown as Env).CHAT_GENERATION as DurableObjectNamespace) ?? null;
  } catch {
    return null;
  }
}