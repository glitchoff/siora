"use client";

/**
 * MCP App wrapper — renders an interactive MCP App (`ui://` resource) inline
 * in the chat transcript via the AI SDK's `experimental_MCPAppRenderer`, in a
 * sandboxed iframe. TICKET-014.
 *
 * The MCP server's HTML is untrusted. It is mounted in a sandboxed iframe that
 * cannot reach the surrounding page; iframe-initiated requests (resource reads,
 * tool calls) are proxied through our host routes, which re-validate server-side.
 */
import { useMemo } from "react";
import {
  experimental_MCPAppRenderer as MCPAppRenderer,
  type MCPAppBridgeHandlers,
  type MCPAppMetadata,
  type MCPAppResource,
  type MCPAppSandboxConfig,
} from "@ai-sdk/react";
import { getMcpAppMeta } from "#/lib/ai/tool-registry";

const sandbox = {
  url: "/mcp-app-sandbox.html",
  className: "h-80 w-full rounded-lg border",
  style: { border: 0 },
} satisfies MCPAppSandboxConfig;

async function loadResource(app: MCPAppMetadata): Promise<MCPAppResource> {
  const serverId = (app as unknown as { serverId?: string }).serverId;
  const response = await fetch("/api/mcp/app-resource", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ serverId, uri: app.resourceUri }),
  });
  if (!response.ok) throw new Error("Failed to load MCP App resource");
  return (await response.json()) as MCPAppResource;
}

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

export function McpAppWrapper({ part }: { part: any }) {
  const appMeta = useMemo(() => getMcpAppMeta(part?.output), [part?.output]);
  // Bind serverId into the proxy handlers so the host routes know which server
  // to connect to.
  const serverId = appMeta?.serverId;
  const boundLoadResource = useMemo(() => {
    return (app: MCPAppMetadata) => loadResource({ ...app, serverId } as never);
  }, [serverId]);
  const boundHandlers = useMemo<MCPAppBridgeHandlers>(() => {
    return {
      ...handlers,
      callTool: (params) =>
        fetch("/api/mcp/app-call", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...params, serverId }),
        }).then((response) => response.json()),
    };
  }, [serverId]);

  if (!appMeta) return null;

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