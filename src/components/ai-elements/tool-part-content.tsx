"use client";

import { useMemo } from "react";
import {
  getToolRenderer,
  getMcpAppMeta,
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
import { ToolDebugPart } from "./tool-debug-part";
import { extractToolPartData } from "./tool-part-utils";

/**
 * Renders a tool part inside MessageContent.
 * - MCP app parts → null (handled by ToolPartAppWrapper)
 * - Registered tools → their custom component
 * - Everything else → generic collapsible Tool card
 */
export function ToolPartContent({ part }: { part: any }) {
  const appMeta = useMemo(() => getMcpAppMeta(part?.output), [part?.output]);
  const toolPartData = useMemo(() => extractToolPartData(part), [part]);

  if (TOOL_DEBUG) return <ToolDebugPart part={part} />;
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
 * Renders MCP app frames at full width outside MessageContent.
 */
export function ToolPartAppWrapper({ part }: { part: any }) {
  const appMeta = useMemo(() => getMcpAppMeta(part?.output), [part?.output]);
  if (!appMeta) return null;
  return (
    <div className="w-full mt-2">
      <McpAppWrapper
        serverId={appMeta.serverId}
        resourceUri={appMeta.resourceUri}
        toolName={appMeta.toolName}
        toolArgs={part?.input}
        toolResult={part?.output}
      />
    </div>
  );
}
