"use client";

import { useEffect } from "react";
import { useLocation } from "@tanstack/react-router";
import { useUser } from "#/lib/use-user";
import { getPosthog } from "#/lib/posthog";
import { getAnonId } from "#/lib/services/anon-id";

/**
 * PostHog wiring, ported from siora-chat's `app/posthog-provider.tsx`.
 *
 * Three adaptations: routing is TanStack (`useLocation().searchStr` for the
 * query string) rather than `next/next`, `identify` carries no `plan` — siora-ai's
 * `User` has no plan field because billing is not ported — and guests are given a
 * STABLE id instead of a fresh one per session (see the identity effect below).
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
    void getPosthog().then((posthog) => {
      if (user && !user.anon && user.id) {
        // A real account. `tier` makes members vs guests a one-click segment,
        // and the signed-in id is stable across devices.
        void posthog.identify(user.id, {
          email: user.email,
          name: user.name,
          tier: "member",
        });
        return;
      }

      if (user?.anon) {
        // A guest. Previously this called `posthog.reset()` and stopped, which
        // discarded the distinct_id every time — so the same returning visitor
        // was counted as a brand new person on each visit, making "anonymous
        // users" a number nobody could act on.
        //
        // Instead: reset once to drop any previously identified identity (a demo
        // session must NOT inherit a signed-in user's events), then re-identify
        // with the stable guest id from `getAnonId()`.
        //
        // `$process_person_profile: false` sets the distinct_id WITHOUT creating
        // a person profile, which keeps `person_profiles: "identified_only"`
        // intact — guests stay countable by distinct_id without turning into
        // full person records.
        const anonId = getAnonId();
        if (!anonId) return; // no storage available; leave the id alone

        posthog.reset();
        void posthog.identify(
          anonId,
          { tier: "anonymous" },
          { $process_person_profile: false },
        );
      }
    });
  }, [user]);

  return <>{children}</>;
}