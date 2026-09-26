import type { UIMessage } from 'ai'

interface ExportOptions {
  excludeToolCalls: boolean
}

type TextPart = { type: 'text'; text: string }
type ToolCallPart = { type: 'tool-call' }
type ToolResultPart = { type: 'tool-result' }
type MessagePart = TextPart | ToolCallPart | ToolResultPart

function isTextPart(p: MessagePart): p is TextPart {
  return p.type === 'text'
}

function extractText(message: UIMessage): string {
  if (Array.isArray(message.parts)) {
    const parts = message.parts as MessagePart[]
    return parts.filter(isTextPart).map(p => p.text || '').join('\n')
  }
  if (typeof (message as unknown as Record<string, unknown>).content === 'string') {
    return (message as unknown as Record<string, unknown>).content as string
  }
  return ''
}

function hasToolParts(message: UIMessage): boolean {
  if (!Array.isArray(message.parts)) return false
  const parts = message.parts as MessagePart[]
  return parts.some(p => p.type === 'tool-call' || p.type === 'tool-result')
}

export function messagesToMarkdown(
  messages: UIMessage[],
  options: ExportOptions = { excludeToolCalls: true },
): string {
  const now = new Date()
  const dateStr = now.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })

  const lines: string[] = [
    '# Chat Export',
    '',
    `Exported on: ${dateStr}`,
    `Messages: ${messages.length}`,
    options.excludeToolCalls ? 'Tool calls excluded' : 'Tool calls included',
    '',
    '---',
    '',
  ]

  for (const msg of messages) {
    const role = msg.role === 'user' ? 'User' : 'Siora'
    const hasTool = hasToolParts(msg)

    if (hasTool && options.excludeToolCalls) {
      const text = extractText(msg)
      if (!text) continue
      lines.push(`### ${role}`)
      lines.push('')
      lines.push(text)
      lines.push('')
    } else {
      const text = extractText(msg)
      lines.push(`### ${role}`)
      lines.push('')
      if (text) lines.push(text)
      if (hasTool) {
        lines.push('')
        lines.push('> *Includes tool calls and results*')
      }
      lines.push('')
    }

    lines.push('---')
    lines.push('')
  }

  return lines.join('\n')
}

export function downloadMarkdown(content: string, filename: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename.endsWith('.md') ? filename : `${filename}.md`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}