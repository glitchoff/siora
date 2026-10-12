/**
 * Prompt-token estimation for the billing reservation.
 *
 * Uses the gpt-tokenizer (gpt-4o encoding) to estimate how many input tokens a
 * step's messages will cost the provider. This is only ever a reservation-time
 * estimate — the actual cost is settled from the provider's reported usage on
 * `onStepFinish`. The worst-case reserve (reserveForStep) covers any drift,
 * plus a refundable safety buffer.
 *
 * Accepts both the UIMessage shape (`{ role, parts }`) used by the request
 * preparation and the ModelMessage shape (`{ role, content }`) handed to
 * `onStepStart`, so the same estimator works at both call sites.
 */
import { encodeChat } from 'gpt-tokenizer'

interface ChatMessage {
  role: string
  content: string
}

type PartLike = { type?: string; text?: string; args?: unknown; result?: unknown; output?: unknown }

function partsToText(parts: unknown[] | undefined): string {
  if (!Array.isArray(parts)) return ''
  return parts
    .map((p) => {
      const part = p as PartLike
      if (part.type === 'text') return part.text ?? ''
      if (part.type === 'tool-call') return JSON.stringify(part.args ?? {})
      if (
        part.type === 'tool-result' ||
        part.type?.startsWith('tool-') ||
        part.result !== undefined ||
        part.output !== undefined
      ) {
        const res = part.result ?? part.output
        return typeof res === 'string' ? res : JSON.stringify(res ?? {})
      }
      return ''
    })
    .filter(Boolean)
    .join('\n')
}

/** Stringifies a ModelMessage `content`, which is a string or an array of parts. */
function contentToText(content: unknown): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((p) => {
        const part = p as PartLike
        if (part.type === 'text') return part.text ?? ''
        if (part.type === 'image') return '[image]'
        if (part.type === 'file') return '[file]'
        if (part.type === 'tool-call') return JSON.stringify(part.args ?? {})
        if (part.type === 'tool-result' || part.result !== undefined || part.output !== undefined) {
          const res = part.result ?? part.output
          return typeof res === 'string' ? res : JSON.stringify(res ?? {})
        }
        return ''
      })
      .filter(Boolean)
      .join('\n')
  }
  return ''
}

export interface TokenEstimateMessage {
  role: string
  /** UIMessage shape (parts) or ModelMessage shape (content). */
  parts?: unknown[]
  content?: unknown
}

/**
 * gpt-4o tokenizer estimate of a step's input tokens. Accepts messages with
 * either `parts` (UIMessage) or `content` (ModelMessage).
 */
export function estimateInputTokens(messages: TokenEstimateMessage[]): number {
  const chatMessages: ChatMessage[] = []
  for (const m of messages) {
    const content =
      Array.isArray(m.parts) && m.parts.length > 0
        ? partsToText(m.parts)
        : contentToText(m.content)
    if (!content) continue
    let role = m.role === 'developer' ? 'system' : m.role
    if (role === 'tool') role = 'user'
    chatMessages.push({ role, content })
  }
  if (chatMessages.length === 0) return 0
  return encodeChat(chatMessages, 'gpt-4o').length
}