/**
 * Chat title generation.
 *
 * Ported from siora-chat `lib/services/title.ts`, model included: the dedicated
 * cheap instruct model `siora-cf-ministral-3-8b-instruct`
 * (`mistral.ministral-3-8b-instruct` on AWS Bedrock Mantle). It is an `internal`
 * catalog entry so it can never be selected as a chat model, and provider.ts
 * gives it an `ai-retry` fallback to Workers AI's Llama 3.2 1B so a Mantle
 * outage can't kill titles.
 *
 * Deliberately NOT a reasoning model: harmony-format models (gpt-oss) emit into
 * an `analysis` channel and leave `Output.text()` empty, which silently degraded
 * every title to the user-text fallback.
 *
 * Do NOT fall back to `resolveLanguageModel(null)` here: that resolves to the
 * *default chat* model (a frontier reasoning model), which makes every new
 * chat pay for a full K2.6-scale call to emit four words. Titles are generated
 * for every new thread, so this is the one AI call that must stay cheap.
 */
import { Output, streamText } from 'ai'
import { resolveLanguageModel } from '#/lib/ai/provider.ts'

const MAX_TITLE_LENGTH = 50

/** Cheap, fast model — the only AI call that must stay tiny. */
const TITLE_MODEL_SLUG = 'siora-cf-ministral-3-8b-instruct'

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
  console.log('[title] generating', { input: userMessage.slice(0, 80) })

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

    const { model, languageModel } = await resolveLanguageModel(TITLE_MODEL_SLUG)
    console.log('[title] model resolved', { slug: model.value })
    const result = streamText({
      model: languageModel,
      prompt,
      maxOutputTokens: 30,
      temperature: 0.8,
      // No reasoning model here on purpose. gpt-oss (harmony) put its entire
      // answer in the `analysis` channel and left `Output.text()` empty, so the
      // title fell back to the raw user words. A plain instruct model has one
      // text channel and just works.
      output: Output.text(),
    })

    const generated = normalizeTitle(await result.text)
    console.log('[title] generated', { generated })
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
