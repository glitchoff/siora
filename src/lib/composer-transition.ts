/**
 * The one piece of state that lets the composer travel between screens.
 *
 * `/c/new` and a thread each render their own `ChatInput`, and the swap between
 * them happens in a single render with no route change. A CSS transition cannot
 * animate between two elements, and a view transition crossfades the whole page,
 * which reads as a flash on a dark screen.
 *
 * So the position is carried across the swap by hand: the navigation handler
 * records where the old composer was, the new one picks that rect up on mount
 * and animates from it to where it actually sits. That is a FLIP, and it moves
 * exactly one element instead of snapshotting the page.
 *
 * A plain module variable is right here — it is written and read within the same
 * frame, by one component, and never needs to trigger a render.
 */
let pendingRect: DOMRect | null = null;

/** Call immediately before the view swap, while the old composer is still in the DOM. */
export function rememberComposerRect() {
  if (typeof document === "undefined") return;
  const el = document.querySelector<HTMLElement>("[data-composer]");
  pendingRect = el ? el.getBoundingClientRect() : null;
}

/** Read once, on the new composer's mount. Returns null when there is nothing to animate from. */
export function takeComposerRect(): DOMRect | null {
  const rect = pendingRect;
  pendingRect = null;
  return rect;
}
