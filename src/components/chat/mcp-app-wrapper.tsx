/**
 * MCP app wrapper — interactive MCP apps are not ported, so this is a no-op.
 * Kept so `tool-part-content` renders without pulling in MCP infra.
 *
 * The props are declared even though nothing reads them: they are the shape
 * the real wrapper needs, so the call site in `tool-part-content` is already
 * correct and porting the apps is a matter of implementing this body.
 */
type McpAppProps = {
  serverId: string;
  resourceUri: string;
  toolName: string;
  toolArgs: unknown;
  toolResult: unknown;
};

export function McpAppWrapper(_props: McpAppProps) {
  return null;
}
