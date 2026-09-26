import { Loader2 } from 'lucide-react'
import { Tool, ToolContent, ToolHeader } from '#/components/ai-elements/tool'
import { isToolPart } from '#/lib/tool-parts'

type ToolState = 'pending' | 'running' | 'completed' | 'error' | 'partial-call'

const STATE_MAP: Record<ToolState, string> = {
  pending: 'input-streaming',
  running: 'input-available',
  completed: 'output-available',
  error: 'output-error',
  'partial-call': 'input-available',
}

/** Renders a single tool part as a generic card until real renderers port. */
export function ToolPartContent({ part }: { part: any }) {
  const type = part?.type ?? ''
  const name =
    part?.name ?? part?.toolName ?? (type.includes('-') ? type.replace(/^tool-/, '') : type)
  const state = resolveState(part, type)
  const errorText = part?.errorText

  return (
    <Tool defaultOpen={false}>
      <ToolHeader title={String(name ?? 'tool')} type="dynamic-tool" toolName={String(name ?? 'tool')} state={STATE_MAP[state] as any} />
      <ToolContent>
        {errorText ? (
          <div className="text-destructive text-xs">{errorText}</div>
        ) : state === 'running' || state === 'pending' ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
            <span>Running</span>
          </div>
        ) : null}
      </ToolContent>
    </Tool>
  )
}

function resolveState(part: any, type: string): ToolState {
  if (type === 'tool-call') return 'pending'
  if (type === 'tool-result') return 'completed'
  if (part?.state) return part.state as ToolState
  return 'completed'
}

/** App wrapper is a no-op until interactive apps (MCP) are ported. */
export function ToolPartAppWrapper() {
  return null
}

export { isToolPart }

/** Renders the grouped tool timeline rail (tools + reasoning). */
export { ToolTimeline as GroupedToolParts } from '#/components/ai-elements/tool-timeline.tsx'