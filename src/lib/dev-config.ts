/**
 * Dev-only feature flags. Ported from siora-chat — forced off outside dev.
 */
const isDev = process.env.NODE_ENV !== "production";

export const devConfig = {
  /** Show raw tool call input/output instead of polished renderers */
  toolDebug: isDev && false,
  /** Enable @ai-sdk/devtools middleware */
  aiDevTools: isDev && true,

  /**
   * PostHog analytics. Off everywhere for now — the deployment domain isn't
   * enabled on the PostHog project yet, so every event would be dropped.
   * Deliberately NOT `isDev && false`: this one stays off in production too.
   */
  analytics: false,

  /** Log profile toggles. */
  logs: {
    chat: true,
    model: true,
    preflight: true,
    billing: true,
    "tool-calls": true,
    auth: true,
    upload: true,
    mcp: true,
    threads: true,
    title: true,
    cache: true,
    sandbox: false,
  } as Record<string, boolean>,
} as const;