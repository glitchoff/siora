/**
 * Central navigation. Every in-app route change goes through this module and
 * is turned into a single `siora:navigate` event handled by
 * <NavigationHandler />, which owns the actual router/pushState calls and
 * drives the chat store directly. No component dispatches raw navigation
 * events anymore.
 */

export type PendingMessage = {
  text: string;
};

export type ThreadTarget = {
  threadId: string;
  title?: string;
  pendingMessage?: PendingMessage;
  agentId?: string | null;
  /** Explicit URL — used when the destination carries extra bits (e.g. #msg-). */
  href?: string;
};

export type NavigateTarget =
  | ({ kind: "thread" } & ThreadTarget)
  | { kind: "new-chat" }
  | { kind: "route"; href: string };

export const NAVIGATE_EVENT = "siora:navigate";

export function threadHref(target: ThreadTarget): string {
  if (target.href) return target.href;
  /* A target with no thread id means the branch row had no parent thread.
     Without this the template literal silently produced "/c/undefined", which
     the prerenderer then crawled as a real page. */
  if (!target.threadId) return "/c/new";
  return target.agentId ? `/a/${target.agentId}/${target.threadId}` : `/c/${target.threadId}`;
}

function emit(target: NavigateTarget) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(NAVIGATE_EVENT, { detail: target }));
}

/** Open a thread (main or agent). SPA-switches when the chat page is mounted, otherwise real navigation. */
export function goToThread(target: ThreadTarget) {
  emit({ kind: "thread", ...target });
}

/** Start a brand-new main chat. Resets the store and navigates to /c/new. */
export function goToNewChat() {
  emit({ kind: "new-chat" });
}

/** Navigate to any other route. */
export function goTo(href: string) {
  emit({ kind: "route", href });
}
