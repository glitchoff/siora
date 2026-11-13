"use client";

/**
 * tool-part-grouped.tsx - the entry point for the tool-step timeline.
 *
 * There used to be four shells (`pills`, `rail`, `inline`, `card`) behind a
 * setting. Only `pills` was ever used, and four shells meant every polish pass
 * had to be written four times — which is how the styles drifted apart. One
 * shell now, no setting, no lazy chunk.
 */

import { ToolTimeline } from "./tool-timeline";

export function GroupedToolParts({
  parts,
  isStreaming,
}: {
  parts: any[];
  isStreaming?: boolean;
}) {
  return <ToolTimeline parts={parts} isStreaming={isStreaming} />;
}
