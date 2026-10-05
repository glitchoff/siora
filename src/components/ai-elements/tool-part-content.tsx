"use client";

import { useMemo } from "react";
import {
  getToolRenderer,
  getMcpAppFromPart,
} from "#/lib/ai/tool-registry";
import {
  Tool,
  ToolHeader,
  ToolContent,
  ToolInput,
  ToolOutput,
} from "./tool";
import { McpAppWrapper } from "#/components/chat/mcp-app-wrapper";
import { McpToolCard } from "./tool-renderers-mcp";
import { TOOL_DEBUG } from "#/lib/tool-debug";
import { extractToolPartData } from "./tool-part-utils";

/**
 * Plain raw tool card from `tool.tsx` — header, raw JSON input, raw output.
 * Used as the debug renderer and as the generic fallback for unknown tools.
 */
function PlainToolCard({ part, toolPartData }: { part: any; toolPartData: any }) {
  return (
    <Tool>
      <ToolHeader
        type={part?.type as any}
        state={toolPartData.state as any}
        toolName={part?.type === "dynamic-tool" ? part?.toolName : undefined}
      />
      <ToolContent>
        <ToolInput input={toolPartData.input} />
        {(toolPartData.output !== undefined || toolPartData.errorText) && (
          <ToolOutput
            output={toolPartData.output}
            errorText={
              toolPartData.state === "output-error"
                ? toolPartData.errorText || "Error occurred"
                : undefined
            }
          />
        )}
      </ToolContent>
    </Tool>
  );
}

/**
 * Renders a tool part inside MessageContent.
 * - MCP app parts → null (handled by ToolPartAppWrapper)
 * - Registered tools → their custom component
 * - Everything else → generic collapsible Tool card
 */
export function ToolPartContent({ part }: { part: any }) {
  const appMeta = useMemo(() => getMcpAppFromPart(part), [part]);
  const toolPartData = useMemo(() => extractToolPartData(part), [part]);

  if (TOOL_DEBUG) {
    return toolPartData ? <PlainToolCard part={part} toolPartData={toolPartData} /> : null;
  }
  if (appMeta) return null;
  if (!toolPartData) return null;

  const Renderer = getToolRenderer(toolPartData.toolName);
  if (Renderer) return <Renderer part={toolPartData} />;

  // MCP tools have dynamic namespaced names, so they can't be registered by exact
  // name — route them to a dedicated card that shows the app + tool.
  if (typeof toolPartData.toolName === "string" && toolPartData.toolName.startsWith("mcp_")) {
    return <McpToolCard part={toolPartData} />;
  }

  // Suppress hallucinated / failed unknown tool calls
  if (
    toolPartData.state === "output-error" ||
    (!toolPartData.errorText && toolPartData.output === null)
  )
    return null;

  // Generic fallback for unknown/MCP tools
  return <PlainToolCard part={part} toolPartData={toolPartData} />;
}

/**
 * Renders MCP app frames at full width outside MessageContent.
 */
export function ToolPartAppWrapper({ part }: { part: any }) {
  const appMeta = useMemo(() => getMcpAppFromPart(part), [part]);
  if (!appMeta) return null;
  return (
    <div className="w-full mt-2">
      <McpAppWrapper part={part} />
    </div>
  );
}
