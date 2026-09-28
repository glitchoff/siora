"use client";

/**
 * MCP tool renderer — displays a connected MCP app's tool call as a named card.
 *
 * Tool names arrive namespaced as `mcp_<app-slug>_<tool>`. We resolve the app's
 * display name from the MCP store (which is seeded from /api/me) so the card
 * says e.g. "GitHub · search_issues" rather than a raw `mcp_github_...`.
 */
import { useMemo } from "react";
import { Tool, ToolHeader, ToolContent, ToolInput, ToolOutput } from "./tool";
import type { ToolPartData } from "#/lib/ai/tool-registry";
import { useMcpStore } from "#/lib/mcp/store";

function slug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Split `mcp_<app>_<tool>` into { appSlug, tool } when possible. */
function splitMcpName(toolName: string): { appSlug: string; tool: string } | null {
  const rest = toolName.slice(4); // strip "mcp_"
  const sep = rest.indexOf("_");
  if (sep <= 0) return null;
  return { appSlug: rest.slice(0, sep), tool: rest.slice(sep + 1) };
}

export function McpToolCard({ part }: { part: ToolPartData }) {
  const servers = useMcpStore((s) => s.servers);
  const parsed = useMemo(() => splitMcpName(part.toolName), [part.toolName]);

  const appName = useMemo(() => {
    if (!parsed) return "Connected app";
    const server = servers.find((s) => slug(s.name) === parsed.appSlug);
    return server?.name ?? parsed.appSlug;
  }, [parsed, servers]);

  const label = parsed ? `${appName} · ${parsed.tool}` : "Connected app";

  return (
    <Tool>
      <ToolHeader type="tool-call" state={part.state as any} title={label} />
      <ToolContent>
        <ToolInput input={part.input} />
        {(part.output !== undefined || part.errorText) && (
          <ToolOutput
            output={part.output}
            errorText={
              part.state === "output-error" ? part.errorText || "Error occurred" : undefined
            }
          />
        )}
      </ToolContent>
    </Tool>
  );
}