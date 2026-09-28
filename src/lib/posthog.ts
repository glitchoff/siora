import { devConfig } from "./dev-config";

let posthogPromise: Promise<any> | null = null;

/**
 * Stand-in returned while analytics are disabled, so every call site works
 * unchanged and no `if (enabled)` guard is needed at each one.
 */
const NOOP_POSTHOG = {
  capture: () => {},
  identify: () => {},
  reset: () => {},
};

/**
 * Lazily loads the PostHog SDK and initializes it once. The dynamic import
 * keeps posthog-js out of the critical-path bundle; callers get the singleton
 * instance after it resolves.
 *
 * Env comes from `import.meta.env`, not `process.env` — this is Vite, and
 * `import.meta.env.VITE_*` is statically replaced at build time so the values
 * are inlined into the client bundle rather than looked up at runtime.
 */
export function getPosthog(): Promise<any> {
  // Checked before the import: with analytics off we never want to fetch
  // posthog-js at all, so it stays out of the network and out of the bundle.
  if (!devConfig.analytics) return Promise.resolve(NOOP_POSTHOG);

  if (!posthogPromise) {
    posthogPromise = import("posthog-js").then(({ default: posthog }) => {
      const key = import.meta.env.VITE_PUBLIC_POSTHOG_KEY;
      if (!key) {
        console.warn("[PostHog] VITE_PUBLIC_POSTHOG_KEY missing — analytics disabled");
        return posthog;
      }
      posthog.init(key, {
        api_host: import.meta.env.VITE_PUBLIC_POSTHOG_HOST,
        person_profiles: "identified_only",
        capture_pageview: false,
        capture_pageleave: true,
        ...({ defaults: "2026-05-30" } as any),
      });
      return posthog;
    });
  }
  return posthogPromise;
}
