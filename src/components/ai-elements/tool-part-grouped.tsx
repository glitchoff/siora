"use client";

/**
 * tool-part-grouped.tsx — legacy entry point.
 *
 * GroupedToolParts now renders the scira-style timeline. Kept as a thin
 * re-export so chat-box and the tool-part barrel keep working unchanged.
 */
export { ToolTimeline as GroupedToolParts } from "./tool-timeline";