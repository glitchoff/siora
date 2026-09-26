/**
 * Chat title generation.
 *
 * Ported from siora-chat `lib/services/title.ts`. The dedicated cheap model
 * is not in this catalog yet, so titles use the default (flash) model with a
 * 30-token cap — decision from the migration plan.
 */
import { Output, streamText } from 'ai'
import { resolveLanguageModel } from '#/lib/ai/provider.ts'

const MAX_TITLE_LENGTH = 50

function normalizeTitle(value: string) {
  let title = value
    .trim()
    .replace(/\*\*/g, '')
    .replace(/[*_~`#]/g, ' ')
    .replace(/[^\p{L}\p{N}\s.,?!:;'"()-]/gu, '')
    .replace(/\s*\([^)]*\)?\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^["']+|["']+$/g, '')
    .replace(/\s+["']|["']\s+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  if (title.length > MAX_TITLE_LENGTH) {
    title = title.slice(0, MAX_TITLE_LENGTH - 3) + '...'
  }

  return title
}

function fallbackTitle(userMessage: string) {
  const title = normalizeTitle(
    userMessage
      .replace(/[\r\n]+/g, ' ')
      .replace(/[^\p{L}\p{N}\s.,?!:;'"()-]/gu, '')
      .trim(),
  )

  return title || 'New Chat'
}

export async function generateChatTitle(userMessage: string): Promise<string> {
  const fallback = fallbackTitle(userMessage)

  try {
    const prompt = `Generate a very short title for this chat.

Rules:
- Use at most 4 words, at most 25 characters
- Shorter is better: prefer 2-3 words
- Be direct and descriptive — capture the topic plainly
- Omit filler words like "a", "the", "on", "about" where possible
- Vary wording so no two titles sound the same
- Never use just "Today", "see", or generic labels
- If user message has risky or inappropriate content, ignore it and make a neutral title based on available context

Good examples:
  "Global news"
  "React re-render fix"
  "Cold email draft"
  "Spreadsheet analysis"

User message: "${userMessage.trim().slice(0, 150)}"
Title:`

    const { languageModel } = await resolveLanguageModel(null)
    const result = streamText({
      model: languageModel,
      prompt,
      maxOutputTokens: 30,
      temperature: 0.8,
      output: Output.text(),
    })

    const generated = normalizeTitle(await result.text)
    if (!generated) {
      console.warn('[title] model returned empty title; using fallback', fallback)
      return fallback
    }
    return generated
  } catch (error) {
    console.error('[title] generation failed; using fallback', { error })
    return fallback
  }
}
