/**
 * Tool Renderer Registry
 *
 * Maps tool names (e.g. "web_search") to React components that render
 * their UI. Lets you add a custom UI for any tool without touching
 * chat-box.tsx — just call registerToolRenderer() once at module level.
 *
 * @example
 *   import { registerToolRenderer } from "@/lib/ai/tool-registry";
 *   import { WeatherCard } from "@/components/ai-elements/weather-card";
 *
 *   registerToolRenderer("get_weather", ({ part }) => (
 *     <WeatherCard data={part.output} />
 *   ));
 */

import type { ComponentType } from "react";

export interface ToolPartData {
  toolName: string;
  input: unknown;
  output: unknown;
  state: string;
  errorText?: string;
}

export type ToolRendererComponent = ComponentType<{ part: ToolPartData }>;

const registry = new Map<string, ToolRendererComponent>();

export function registerToolRenderer(toolName: string, component: ToolRendererComponent): void {
  registry.set(toolName, component);
}

export function getToolRenderer(toolName: string): ToolRendererComponent | undefined {
  return registry.get(toolName);
}

/**
 * The SDK's `experimental_MCPAppRenderer` resolves an app from
 * `part.toolMetadata.app` — that is the only thing it reads. Our injected
 * `mcp_<slug>_<tool>` names are synthetic, so the tool's own metadata is what
 * carries the app descriptor (plus the `serverId` we add, which the SDK has no
 * way to know).
 */
export function getMcpAppFromPart(part: unknown): Record<string, unknown> | null {
  if (!part || typeof part !== "object") return null;
  const meta = (part as { toolMetadata?: { app?: unknown } }).toolMetadata?.app;
  if (!meta || typeof meta !== "object") return null;
  const app = meta as Record<string, unknown>;
  // Same shape check the SDK applies, so we agree on what counts as an app.
  if (
    app.mimeType !== "text/html;profile=mcp-app" ||
    typeof app.resourceUri !== "string" ||
    !app.resourceUri.startsWith("ui://")
  )
    return null;
  return app;
}

export function getMcpAppMeta(
  output: unknown,
): { serverId: string; resourceUri: string; toolName: string } | null {  if (!output) return null;
  let obj = output;
  if (typeof output === "string") {
    try {
      obj = JSON.parse(output);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== "object") return null;
  const directMeta =
    (obj as Record<string, unknown>).__siora_mcp_app ||
    (obj as Record<string, unknown>).__scira_mcp_app;
  if (directMeta) return directMeta as any;
  const sc = (obj as Record<string, unknown>).structuredContent;
  if (sc && typeof sc === "object") {
    return ((sc as Record<string, unknown>).__siora_mcp_app ||
      (sc as Record<string, unknown>).__scira_mcp_app) as any;
  }
  return null;
}

export function isToolPartType(type: string): boolean {
  return (
    type === "dynamic-tool" ||
    (type.startsWith("tool-") && type !== "tool-call" && type !== "tool-result")
  );
}

/**
 * Tools whose parts can be visually grouped inside a collapsible
 * "working steps" card. Everything else renders as its own card.
 */
export const GROUPABLE_TOOLS = new Set([
  "datetime",
  "weather",
  "web_search",
  "duckduckgo_search",
  "retrieve",
  "basic_retrieve",
  "academic_search",
  "read_paper_abstract",
  "read_arxiv_paper",
  "grep_search",
  "code_mode",
  "list_tools",
  "load_mcp_tool",
  "sandbox_bash",
  "sandbox_task",
  "sandbox_create_file",
  "sandbox_str_replace",
  "sandbox_view",
  "sandbox_load_skills",
  "sandbox_search_skill",
  "sandbox_load_skill",
  "movie_tv_search",
  "trending_movies",
  "trending_tv",
  "search_anime",
  "get_seasonal_anime",
  "get_top_anime",
  "get_anime_details",
  "search_manga",
  "get_manga_details",
  "get_top_manga",
  "get_sports_scoreboard",
  "get_sports_news",
  "get_sports_teams",
  "get_sports_game_summary",
  "get_sports_rankings",
  "get_cricket_scores",
  "get_cricket_match_details",
  "get_cricket_match_commentary",
  "crypto_price",
  "crypto_trending",
  "crypto_market_data",
  "fear_greed_index",
  "add_memory",
  "delete_memory",
]);

/** Convenience predicate — mirrors the inline check in groupMessageParts. */
export function isGroupableTool(toolName: string): boolean {
  // MCP tools are namespaced `mcp_<slug>_<tool>` — the slug is dynamic, so an
  // exact Set lookup can never match them. Without this, every connector call
  // falls out of the run as a standalone part and the timeline fragments.
  if (toolName.startsWith("mcp_")) return true;
  return GROUPABLE_TOOLS.has(toolName);
}
