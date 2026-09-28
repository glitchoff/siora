"use client";

import { useEffect } from "react";
import { useLocation } from "@tanstack/react-router";
import { useUser } from "#/lib/use-user";
import { getPosthog } from "#/lib/posthog";

/**
 * PostHog wiring, ported from siora-chat's `app/posthog-provider.tsx`.
 *
 * Two adaptations: routing is TanStack (`useLocation().searchStr` for the
 * query string) rather than `next/navigation`, and `identify` carries no
 * `plan` — siora-ai's `User` has no plan field because billing is not ported.
 */
export function PostHogProvider({ children }: { children: React.ReactNode }) {
  const { user } = useUser();
  const { pathname, searchStr } = useLocation();

  // Load the SDK during idle so tracking is available before any capture fires.
  useEffect(() => {
    if (typeof window !== "undefined" && "requestIdleCallback" in window) {
      const id = window.requestIdleCallback(
        () => {
          void getPosthog();
        },
        { timeout: 3000 },
      );
      return () => window.cancelIdleCallback?.(id);
    }
  }, []);

  // Pageviews are captured manually: `capture_pageview` is off in init, so the
  // static shell's own load is never counted and only real navigations are.
  useEffect(() => {
    if (!pathname) return;
    const url = window.origin + pathname + (searchStr ? `?${searchStr}` : "");
    void getPosthog().then((posthog) =>
      posthog.capture("$pageview", { $current_url: url }),
    );
  }, [pathname, searchStr]);

  useEffect(() => {
    if (user && !user.anon && user.id) {
      void getPosthog().then((posthog) =>
        posthog.identify(user.id, {
          email: user.email,
          name: user.name,
        }),
      );
    } else if (user?.anon) {
      // A demo session must not inherit the previous identity's events.
      void getPosthog().then((posthog) => posthog.reset());
    }
  }, [user]);

  return <>{children}</>;
}
