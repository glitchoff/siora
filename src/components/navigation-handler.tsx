"use client";

import { useEffect } from "react";
import { useNavigate, useLocation } from "@tanstack/react-router";
import { NAVIGATE_EVENT, threadHref, type NavigateTarget } from "#/lib/router";
import { useChatStore } from "#/lib/stores/chat";
import { rememberComposerRect } from "#/lib/composer-transition";

/**
 * The single consumer of the central navigation event. It owns the real
 * router + pushState calls and drives the chat store directly, so state and
 * URL always stay in sync. Mounted once in the app layout.
 *
 * Chat-area pages (`/`, `/c/*`, `/a/*`) keep ChatPage mounted; switching
 * threads there only updates the URL + store (pushState + switchToThread), so
 * ChatPage re-renders off the store's `view` and the controller auto-sends the
 * pending message. Other routes use real router navigation.
 */
function isChatArea(pathname: string): boolean {
  if (pathname === "/") return true;
  return pathname.startsWith("/c/") || pathname.startsWith("/a/");
}

export function NavigationHandler() {
  const location = useLocation();
  const navigate = useNavigate();
  const pathname = location.pathname ?? "";

  useEffect(() => {
    const handler = (e: Event) => {
      const target = (e as CustomEvent<NavigateTarget>).detail;
      if (!target) return;

      if (target.kind === "new-chat") {
        useChatStore.getState().resetNewChat();
        const p = window.location.pathname;
        if (p === "/") {
          window.history.pushState({}, "", "/c/new");
        } else if (p !== "/c/new") {
          navigate({ to: "/c/$id", params: { id: "new" } });
        }
        return;
      }

      if (target.kind === "route") {
        navigate({ to: target.href });
        return;
      }

      // kind: "thread"
      const href = threadHref(target);
      if (isChatArea(pathname)) {
        // Record where the composer sits before the swap, so the next screen can
        // animate its own composer out of that exact rect. See
        // `#/lib/composer-transition` — this is a one-element FLIP, not a page
        // crossfade.
        rememberComposerRect();
        window.history.pushState({}, "", href);
        void useChatStore.getState().switchToThread(target.threadId, {
          title: target.title,
          pendingMessage: target.pendingMessage,
        });
      } else {
        navigate({ to: href });
      }
    };
    window.addEventListener(NAVIGATE_EVENT, handler as EventListener);
    return () => window.removeEventListener(NAVIGATE_EVENT, handler as EventListener);
  }, [navigate, pathname]);

  return null;
}