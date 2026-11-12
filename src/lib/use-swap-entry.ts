"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A one-shot flag for the new-chat → thread swap.
 *
 * The swap happens without a route change: `NavigationHandler` pushes the URL
 * and switches the store's `view`, so `ChatPage` swaps one subtree for another
 * in a single render. There is no unmount to hang a CSS animation off, and no
 * router transition to hook.
 *
 * So the swap is detected here and `entering` is true for one short window after
 * it. The thread view uses it to fade and rise in. It fires only on the swap —
 * not on a reload of a thread URL, not on switching between two threads, which
 * is a lateral move and should not feel like an arrival.
 *
 * Returns false when motion is reduced, so the caller can skip the animation
 * entirely rather than run it at zero duration.
 */
export function useSwapEntry(active: boolean, durationMs = 420) {
  const [entering, setEntering] = useState(false);
  const prev = useRef(active);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const was = prev.current;
    prev.current = active;

    // Only a false → true flip is an arrival.
    if (was || !active) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    setEntering(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setEntering(false), durationMs);

    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [active, durationMs]);

  return entering;
}
