"use client";

/**
 * tool-part-grouped.tsx - legacy entry point.
 *
 * GroupedToolParts renders the tool-step timeline in whichever style the user
 * picked in Settings. The variant shells are lazy-loaded, so the default chat
 * bundle doesn't pay for the styles nobody selected, and every style stays
 * available if the user switches later.
 */

import { Suspense, lazy } from "react";

import { useSettingsStore, type ToolGroupStyle } from "#/lib/stores/settings";
import { ToolTimeline as ToolTimelineDefault } from "./tool-timeline";

const ToolTimelineVariants = lazy(
  () => import("./tool-timeline-variants").then((m) => ({ default: m.ToolTimelineVariant }))
);

function VariantFallback() {
  return <div className="not-prose my-2 mb-3 h-9 w-full rounded-2xl bg-muted/20" />;
}

export function GroupedToolParts({
  parts,
  isStreaming,
}: {
  parts: any[];
  isStreaming?: boolean;
}) {
  const style = useSettingsStore((s) => s.toolGroupStyle);

  // `card` is the original timeline, already in the main bundle.
  if (style === ("card" satisfies ToolGroupStyle)) {
    return <ToolTimelineDefault parts={parts} isStreaming={isStreaming} />;
  }

  return (
    <Suspense fallback={<VariantFallback />}>
      <ToolTimelineVariants variant={style} parts={parts} isStreaming={isStreaming} />
    </Suspense>
  );
}
