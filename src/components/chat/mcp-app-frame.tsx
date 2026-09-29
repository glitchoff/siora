"use client";

/**
 * The MCP App iframe itself — split out of `mcp-app-wrapper.tsx` so the wrapper
 * can `React.lazy` it. The renderer pulls in the bridge + sandbox plumbing, so
 * it should only be downloaded when an app part is actually on screen.
 */
import { useMemo } from "react";
import {
  experimental_MCPAppRenderer as MCPAppRenderer,
  type MCPAppBridgeHandlers,
  type MCPAppMetadata,
  type MCPAppResource,
  type MCPAppSandboxConfig,
} from "@ai-sdk/react";
import { useMcpAppStore } from "#/lib/stores/mcp-app";

const sandbox = {
  url: "/mcp-app-sandbox.html",
  className: "h-80 w-full rounded-lg border",
  style: { border: 0 },
} satisfies MCPAppSandboxConfig;

const handlers: MCPAppBridgeHandlers = {
  callTool: (params) =>
    fetch("/api/mcp/app-call", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    }).then((response) => response.json()),
  openLink: ({ url }) => {
    window.open(url, "_blank", "noopener,noreferrer");
    return {};
  },
};

export default function McpAppFrame({
  part,
  serverId,
}: {
  part: any;
  serverId: string;
}) {
  // Shared per-app HTML cache: concurrent mounts of the same app join one
  // request, and later mounts (scroll-back, repeat call) reuse the result.
  const loadResource = useMcpAppStore((s) => s.loadResource);
  const boundLoadResource = useMemo(() => {
    return async (app: MCPAppMetadata): Promise<MCPAppResource> => {
      if (!serverId) throw new Error("MCP App is missing its server id");
      return (await loadResource(serverId, app.resourceUri)) as MCPAppResource;
    };
  }, [serverId, loadResource]);
  const boundHandlers = useMemo<MCPAppBridgeHandlers>(
    () => ({
      ...handlers,
      callTool: (params) =>
        fetch("/api/mcp/app-call", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...params, serverId }),
        }).then((response) => response.json()),
    }),
    [serverId],
  );

  return (
    <MCPAppRenderer
      part={part}
      sandbox={sandbox}
      loadResource={boundLoadResource}
      handlers={boundHandlers}
      fallback={
        <div className="flex h-40 items-center justify-center rounded-lg border text-sm text-muted-foreground">
          Loading app…
        </div>
      }
    />
  );
}
