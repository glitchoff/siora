/**
 * Tool-part grouping — self-contained until the tool registry is ported.
 *
 * Groups consecutive tool parts into a single timeline card; reasoning is
 * always grouped. No server tool catalog is needed for this shape.
 */

export function isToolPart(part: { type?: string } | null | undefined): boolean {
  const type = part?.type ?? ''
  return type === 'tool-call' || type === 'tool-result' || type === 'tool' || type === 'dynamic-tool' || type.startsWith('tool-')
}

/**
 * Segments a message's parts into grouped-tool and single-part segments.
 * All tool parts collapse into one rail; everything else renders individually.
 */
export function groupMessageParts(parts: any[] | undefined, isStreaming = false) {
  if (!parts) {
    if (isStreaming) {
      return [{ type: 'grouped-tools', parts: [], key: 'grouped-tools-unified' }]
    }
    return []
  }

  const isGroupable = (part: any) => {
    if (part?.type === 'reasoning') return true
    return isToolPart(part)
  }

  const workflowParts: any[] = []
  const otherSegments: any[] = []

  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    if (isGroupable(part)) {
      workflowParts.push(part)
    } else {
      otherSegments.push({ type: 'single-part', part, key: `single-part-${i}` })
    }
  }

  const hasVisibleContent = otherSegments.some((s) => {
    if (s.part?.type === 'text') return !!s.part.text?.trim()
    if (s.part?.type === 'file') return true
    return false
  })

  const segments: any[] = []
  if (workflowParts.length > 0 || (isStreaming && !hasVisibleContent)) {
    segments.push({ type: 'grouped-tools', parts: workflowParts, key: 'grouped-tools-unified' })
  }
  segments.push(...otherSegments)
  return segments
}