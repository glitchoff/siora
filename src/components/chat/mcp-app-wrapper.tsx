"use client";

/**
 * MCP App wrapper — the shell around an interactive MCP App (`ui://` resource).
 *
 * Responsibilities, deliberately kept out of the renderer itself:
 *   - a collapsible header, so a transcript full of app cards stays readable
 *   - mount the renderer only once the part is near the viewport, and only then
 *     download its chunk. App HTML is fetched through the shared store when the
 *     frame mounts, so collapsing and re-expanding reuses the cached HTML.
 *
 * The MCP server's HTML is untrusted. It is mounted by the SDK in a sandboxed
 * iframe that cannot reach this page; iframe-initiated requests (resource
 * reads, tool calls) are proxied through our host routes, which re-validate
 * server-side.
 */
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Puzzle } from "lucide-react";
import { getMcpAppFromPart } from "#/lib/ai/tool-registry";
import { cn } from "#/lib/utils";

// The renderer carries the bridge + sandbox plumbing; keep it out of the initial
// bundle and load it only when an app part is on screen.
const McpAppFrame = lazy(() => import("./mcp-app-frame"));

function useInView<T extends HTMLElement>(enabled: boolean) {
  const ref = useRef<T | null>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || inView) return;
    // Without IntersectionObserver (SSR/tests) mount immediately.
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      // Start fetching a little before it scrolls in, so the app is usually
      // painted by the time the user reads it.
      { rootMargin: "200px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [inView]);

  return { ref, inView: inView || !enabled };
}

export function McpAppWrapper({ part }: { part: any }) {
  // The renderer resolves the app from `part.toolMetadata.app`; we only read it
  // here to learn the server identity the proxy routes need.
  const appMeta = useMemo(() => getMcpAppFromPart(part), [part]);
  const serverId = appMeta?.serverId as string | undefined;
  const serverName = (appMeta?.serverName as string | undefined) ?? "MCP App";
  const toolName = (appMeta?.toolName as string | undefined) ?? "";

  const [open, setOpen] = useState(false);
  const { ref, inView } = useInView<HTMLDivElement>(open);

  if (!appMeta) return null;

  return (
    <div ref={ref} className="not-prose my-2 w-full">
      <div className="overflow-hidden rounded-xl border border-border/60 bg-card/40 shadow-sm">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-muted/40"
        >
          <Puzzle className="size-4 shrink-0 text-primary" />
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
            {serverName}
            {toolName && (
              <span className="ml-1.5 font-mono text-xs text-muted-foreground">
                {toolName}
              </span>
            )}
          </span>
          <ChevronDown
            className={cn(
              "size-4 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-180",
            )}
          />
        </button>

        {open && (
          <div className="border-t border-border/60 p-2">
            {inView ? (
              <Suspense
                fallback={
                  <div className="flex h-40 items-center justify-center rounded-lg border text-sm text-muted-foreground">
                    Loading app…
                  </div>
                }
              >
                <McpAppFrame part={part} serverId={serverId!} />
              </Suspense>
            ) : (
              <div className="flex h-20 items-center justify-center rounded-lg border border-dashed text-xs text-muted-foreground">
                Scroll into view to load
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
