/**
 * Simple no-LLM portrait editor.
 *
 * `addMemoryTool`/`deleteMemoryTool` call this in the background. It parses the
 * instruction text: a "Forget:" instruction removes matching lines; anything
 * else appends the instruction as a new paragraph (deduped). No model call.
 */
import { getPortrait, savePortrait } from '#/lib/db/portrait'

const MAX_WORDS = 1600

export async function editPortrait(
  userId: string,
  instruction: string,
): Promise<{ ok: boolean; content: string; tokens: number }> {
  const current = await getPortrait(userId)
  const base = current?.content ?? ''

  const isForget = /^forget:/i.test(instruction.trim()) || /\bforget\b/i.test(instruction)

  let content: string
  if (isForget) {
    const topic = instruction
      .replace(/^forget:\s*/i, '')
      .trim()
      .toLowerCase()
    content = removeTopicLines(base, topic)
  } else {
    const line = normalizeWhitespace(
      instruction.replace(/^remember:\s*/i, '').trim(),
    )
    content = addLine(base, line)
  }

  content = capWords(content, MAX_WORDS)
  await savePortrait(userId, content)
  return { ok: true, content, tokens: content.split(/\s+/).length }
}

function normalizeWhitespace(s: string): string {
  return s.replace(/\s+/g, ' ').trim()
}

/** Drop paragraphs that mention the topic text (case-insensitive). */
function removeTopicLines(content: string, topic: string): string {
  if (!topic) return content
  const paragraphs = content
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
  const kept = paragraphs.filter((p) => !p.toLowerCase().includes(topic))
  return kept.join('\n')
}

/** Append as a new paragraph unless the exact line already exists. */
function addLine(content: string, line: string): string {
  if (!line) return content
  const paragraphs = content
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
  if (paragraphs.some((p) => normalizeWhitespace(p).toLowerCase() === line.toLowerCase())) {
    return content
  }
  paragraphs.push(line)
  return paragraphs.join('\n')
}

function capWords(content: string, max: number): string {
  const words = content.split(/\s+/).filter(Boolean)
  if (words.length <= max) return content
  return words.slice(0, max).join(' ')
}