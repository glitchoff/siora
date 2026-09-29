/**
 * Conversion of streamText tool-call content into persistable UI parts.
 * Shared by onEnd (full run) and onAbort (partial run).
 *
 * Ported from siora-chat `app/api/chat/tool-part.ts`.
 */

/** Build the UI-native `tool-<name>` part for a tool-call + its result. */
export function buildToolPartToSave(
  part: { toolName?: string; toolCallId?: string; input?: unknown; args?: unknown },
  toolResults: any[],
): {
  type: string;
  toolCallId?: string;
  state: string;
  input: unknown;
  output?: unknown;
  errorText?: string;
} | null {
  const matched = toolResults.find(tr => tr.toolCallId === part.toolCallId);
  // Hallucinated call with no matched result — caller should skip it.
  if (!matched) return null;

  const raw = matched.result ?? matched.output ?? matched;
  const isError =
    raw instanceof Error ||
    (raw && typeof raw === 'object' && (raw.type === 'error' || raw.name === 'Error'));
  const resultText = typeof raw === 'string' ? raw : String(raw ?? '');

  if (isError) {
    return {
      type: `tool-${part.toolName}`,
      toolCallId: part.toolCallId,
      state: 'output-error',
      input: part.input ?? part.args ?? {},
      errorText: resultText,
    };
  }
  return {
    type: `tool-${part.toolName}`,
    toolCallId: part.toolCallId,
    state: 'output-available',
    input: part.input ?? part.args ?? {},
    output: raw,
  };
}

/**
 * Flattens completed steps' content into the UI-part list we persist:
 * text/reasoning/file pass through; tool-calls become `tool-<name>` parts
 * carrying their terminal state.
 */
export function buildPartsToSave(steps: any[]): any[] {
  const allParts = steps.flatMap(s => s?.content ?? []) as any[];
  const toolResults = steps.flatMap(s => s?.toolResults ?? []) as any[];

  const partsToSave: any[] = [];
  for (const part of allParts) {
    if (part?.type === 'text' || part?.type === 'reasoning' || part?.type === 'file') {
      partsToSave.push(part);
    } else if (part?.type === 'tool-call') {
      const toolPart = buildToolPartToSave(part, toolResults);
      if (toolPart) partsToSave.push(toolPart);
    }
  }
  return partsToSave;
}
