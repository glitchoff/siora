/**
 * Conversion of streamText tool-call content into persistable UI parts.
 * Shared by onEnd (full run) and onAbort (partial run).
 *
 * Ported from siora-chat `app/api/chat/tool-part.ts`.
 */

/** Build the UI-native `tool-<name>` part for a tool-call + its result. */
export function buildToolPartToSave(
  part: {
    toolName?: string
    toolCallId?: string
    input?: unknown
    args?: unknown
    toolMetadata?: unknown
  },
  toolResults: any[],
): {
  type: string
  toolCallId?: string
  state: string
  input: unknown
  output?: unknown
  errorText?: string
  toolMetadata?: unknown
} | null {
  const matched = toolResults.find(tr => tr.toolCallId === part.toolCallId);
  // Hallucinated call with no matched result — caller should skip it.
  if (!matched) return null;

  const raw = matched.result ?? matched.output ?? matched;
  const isError =
    raw instanceof Error ||
    (raw && typeof raw === 'object' && (raw.type === 'error' || raw.name === 'Error'));
  const resultText = typeof raw === 'string' ? raw : String(raw ?? '');

  // `toolMetadata` carries the MCP App descriptor (`app`: mimeType +
  // resourceUri + our serverId). Without it a reloaded thread loses the app and
  // the part degrades to a plain tool card.
  const toolMetadata = part.toolMetadata ? { toolMetadata: part.toolMetadata } : {};

  if (isError) {
    return {
      type: `tool-${part.toolName}`,
      toolCallId: part.toolCallId,
      state: 'output-error',
      input: part.input ?? part.args ?? {},
      errorText: resultText,
      ...toolMetadata,
    };
  }
  return {
    type: `tool-${part.toolName}`,
    toolCallId: part.toolCallId,
    state: 'output-available',
    input: part.input ?? part.args ?? {},
    output: raw,
    ...toolMetadata,
  };
}

/**
 * Flattens completed steps' content into the UI-part list we persist:
 * text/reasoning/file pass through; tool-calls become `tool-<name>` parts
 * carrying their terminal state.
 */
export function buildPartsToSave(steps: any[], tools?: Record<string, any>): any[] {
  const allParts = steps.flatMap(s => s?.content ?? []) as any[];
  const toolResults = steps.flatMap(s => s?.toolResults ?? []) as any[];

  const partsToSave: any[] = [];
  for (const part of allParts) {
    if (part?.type === 'text' || part?.type === 'reasoning' || part?.type === 'file') {
      partsToSave.push(part);
    } else if (part?.type === 'tool-call') {
      // Step content omits `toolMetadata`, but the UI part needs it — that is
      // where the MCP App descriptor lives. Read it off the live tool
      // definition, which is the same object the renderer keys off.
      const metadata = tools?.[part.toolName as string]?.metadata;
      const toolPart = buildToolPartToSave(
        metadata ? { ...part, toolMetadata: metadata } : part,
        toolResults,
      );
      if (!toolPart) continue;
      // `dynamicTool(...)` parts use `type: 'dynamic-tool'` + a separate
      // `toolName` field rather than encoding it in the type string.
      if (part.dynamic) {
        toolPart.type = 'dynamic-tool';
        (toolPart as Record<string, unknown>).toolName = part.toolName;
      }
      if (part.providerExecuted) {
        (toolPart as Record<string, unknown>).providerExecuted = true;
      }
      partsToSave.push(toolPart);
    }
  }
  return partsToSave;
}
