import {
  getMcpAppFromPart,
  isToolPartType,
  isGroupableTool,
} from "#/lib/ai/tool-registry";
import { TOOL_DEBUG } from "#/lib/tool-debug";
import { extractToolPartData } from "./tool-part-utils";

export function isToolPart(part: { type?: string }): boolean {
  return isToolPartType(part.type ?? "");
}

/**
 * Segments message parts into one grouped-tool card and single-part segments.
 * All groupable tools (web search, sandbox, sports, etc.) collapse into a single
 * timeline so they render as one contiguous rail; everything else renders
 * individually.
 */
export function groupMessageParts(parts: any[] | undefined, isStreaming = false) {
  if (!parts) {
    if (isStreaming && !TOOL_DEBUG) {
      return [{ type: "grouped-tools", parts: [], key: "grouped-tools-unified" }];
    }
    return [];
  }

  const isGroupable = (part: any) => {
    // Debug mode renders each tool call raw via tool.tsx — never collapse them.
    if (TOOL_DEBUG) return false;
    if (part.type === "reasoning") return true;
    if (!isToolPart(part)) return false;
    const toolPartData = extractToolPartData(part);
    if (!toolPartData) return false;
    if (getMcpAppFromPart(part)) return false;
    return isGroupableTool(toolPartData.toolName);
  };

  const workflowParts: any[] = [];
  const otherSegments: any[] = [];

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (isGroupable(part)) {
      workflowParts.push(part);
    } else {
      otherSegments.push({ type: "single-part", part, key: `single-part-${i}` });
    }
  }

  const hasVisibleContent = otherSegments.some((s) => {
    if (s.part.type === "text") return !!s.part.text?.trim();
    if (s.part.type === "file") return true;
    return false;
  });

  const segments: any[] = [];
  if (!TOOL_DEBUG && (workflowParts.length > 0 || (isStreaming && !hasVisibleContent))) {
    segments.push({ type: "grouped-tools", parts: workflowParts, key: "grouped-tools-unified" });
  }
  segments.push(...otherSegments);
  return segments;
}
