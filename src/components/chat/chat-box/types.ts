import type { UIMessage } from 'ai'

/** Max height (px) of a user bubble before it collapses behind "Show more". */
export const USER_MESSAGE_MAX_HEIGHT = 125

/** Loose shape of a streamed UI message part we know how to render. */
export type ChatMessagePart = {
  type?: string
  text?: string
  url?: string
  mediaType?: string
  filename?: string
  data?: {
    title?: string
    feature?: string
    used?: number
    limit?: number
    allowed?: boolean
  }
}

/** A run of consecutive image file parts rendered as one gallery. */
export type ImageSegment = {
  type: 'images'
  images: { url: string; filename?: string; mediaType?: string }[]
  key: string
}

/** A single part rendered on its own (text, file, tool…). */
export type SinglePartSegment = {
  type: 'single-part'
  part: ChatMessagePart
  key: string
}

/** Consecutive tool parts bundled into one grouped card. */
export type GroupedToolsSegment = {
  type: 'grouped-tools'
  parts: ChatMessagePart[]
  key: string
}

/** Any renderable slice of a message's parts list. */
export type ChatOutlineSegment = GroupedToolsSegment | SinglePartSegment | ImageSegment

/**
 * Checks whether an assistant message has produced any visible content yet.
 * Reasoning and tool activity count — not just text deltas.
 */
export function messageHasFirstToken(message: UIMessage): boolean {
  const parts = message.parts as ChatMessagePart[] | undefined
  if (!parts) return false
  return parts.some((p) => {
    if (p.type === 'text') return !!p.text
    if (p.type === 'reasoning') return true
    if (p.type === 'file') return true
    if (p.type === 'dynamic-tool' || p.type?.startsWith('tool-')) return true
    return false
  })
}

/** Text of a message (all text parts joined, legacy content fallback). */
export function textOf(message: UIMessage): string {
  let text = ''
  if (Array.isArray(message.parts) && message.parts.length > 0) {
    text = (message.parts as ChatMessagePart[])
      .filter((part) => part.type === 'text')
      .map((part) => part.text || '')
      .join('\n')
  }
  if (!text) {
    const withContent = message as UIMessage & { content?: unknown }
    if (typeof withContent.content === 'string') text = withContent.content
  }
  return text.trim()
}

/** Raw parts array of a message (empty array fallback). */
export function partsOf(message: UIMessage): ChatMessagePart[] {
  return (message.parts as ChatMessagePart[] | undefined) ?? []
}