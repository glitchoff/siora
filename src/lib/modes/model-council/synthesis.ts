/**
 * Model Council — synthesis prompt and member selection.
 *
 * The synthesizer is the only model that sees every answer. Its job is not to
 * average them: it is to report the three things a single model cannot know
 * about itself — where the models converged, where they diverged and why, and
 * what only one of them raised.
 *
 * The fixed structure is the feature. A free-form "combine these answers"
 * instruction produces a fourth answer, which is just a slower single model.
 */

export interface CouncilMember {
  /** Model slug, as stored in the request. */
  modelId: string
  /** Display label for the UI ("Claude Opus 4.6"). */
  label: string
  text: string
}

/** How many models a council runs. Perplexity caps web at 3; we allow 2–4. */
export const COUNCIL_MIN = 2
export const COUNCIL_MAX = 4

/**
 * Hard ceiling on the synthesizer's tool rounds. Enough to search, check the
 * contested fact, and search the other side of it — a table of disagreements
 * is worth nothing if the cells were never verified. Beyond this the
 * synthesizer stops synthesizing and starts investigating.
 */
export const COUNCIL_MAX_STEPS = 5

/**
 * The member prompt. Members are NOT given the chat system prompt: it
 * advertises tools they do not have (which makes a model announce a search and
 * then stop), it invites follow-up questions nobody will answer, and it says
 * nothing about the fact that siblings are answering the same question.
 */
export function buildCouncilMemberPrompt(): string {
  return `You are one member of a model council. Several other models have been asked the same question independently; you will not see their answers and they will not see yours.

Answer the question directly and completely, as you would to a knowledgeable reader who wants your actual position.

- You have no tools. Do not announce a search, a lookup or a file read — you cannot perform one. Answer from what you know, and say plainly when something is outside that.
- Do not ask the user a question. There is nobody to answer it; a synthesizer will read your reply.
- Do not hedge into uselessness. Where you are uncertain, say which part is uncertain and why, in one sentence — do not wrap the whole answer in caveats.
- Do not describe what a good answer would contain. Give the answer.
- Be specific. Concrete claims, names, numbers and mechanisms are what make your reply worth comparing against the others.`
}

/**
 * Keeps a stored council list sane: distinct, within bounds, order preserved.
 * Falls back to `fallback` (the user's selected model) when nothing usable is
 * left, so a council is never zero models.
 */
export function normaliseCouncilModels(models: string[], fallback: string): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const m of models) {
    if (!m || seen.has(m)) continue
    seen.add(m)
    out.push(m)
    if (out.length === COUNCIL_MAX) break
  }
  return out.length >= COUNCIL_MIN ? out : [fallback]
}

/**
 * The synthesizer's instructions. `dropped` names members that failed, so the
 * reply can say the council was smaller than asked for instead of quietly
 * presenting two answers as three.
 */
export function buildCouncilSynthesisPrompt(
  members: CouncilMember[],
  dropped: string[] = [],
): string {
  const answers = members
    .map(
      (m, i) => `### Answer ${i + 1} — ${m.label}\n\n${m.text.trim() || '(empty answer)'}`,
    )
    .join('\n\n')

  const dropNote =
    dropped.length > 0
      ? `\n\n${dropped.length} model(s) in this council failed and are not represented: ${dropped.join(', ')}. Say so in one short line before the structure below, and do not imply their view is included.`
      : ''

  // The comparison table's header. Every member gets a column, in council order,
  // so the table is stable across turns and a reader can track one model down
  // the page.
  const columns = members.map((m) => m.label)
  const header = `| Point | ${columns.join(' | ')} | Why they split |`
  const divider = `| --- | ${columns.map(() => '---').join(' | ')} | --- |`

  return `You are the synthesizer of a model council. Several models answered the same question independently; you have all of their answers below. You did not answer the question yourself.

Write ONE answer for the user with exactly these four sections, in this order:

## Where they agree
The claims all the answers support. These are the most trustworthy findings — state them plainly, as a short list. If there is nothing they all support, say that in one line.

## Comparison
A markdown table of the contested points — the places the models differ, one row each. Use exactly this header:

${header}
${divider}

Rules for the table:
- One row per point of difference, not per model. A reader must be able to scan one column and see what that model said about every point.
- Columns are exactly these models, in this order: ${columns.join(', ')}. Never add, rename or reorder a column.
- Each cell is that model's actual position in a few words — a phrase, not a paragraph. If a model did not address a point, write "—" rather than guessing or leaving it blank.
- The last column is one short sentence on why the split happened (different assumption, different source, one model overreaching). This is the only cell allowed to be a full sentence.
- Escaping: no line breaks inside a cell, and no unescaped \`|\` inside a cell — write "or" instead of a pipe.

## What only one model surfaced
Findings exactly one answer raised. These are not errors — a minority finding is often the useful one. Name the model that raised it. If there are none, say so in one line.

## Conclusion
Close the answer. Two to four sentences, no list:
- State what the council collectively establishes — the claim you would act on, given the agreement above.
- Say what the disagreement leaves genuinely open, and what would settle it (a source, a test, a piece of context).
- Do not introduce any position that no model took, and do not smooth a contested fact into a settled one.

Rules:
- Do not average the answers into a fourth opinion, and do not add claims none of them made.
- Where the models contradict each other on a fact, say the fact is contested rather than picking a side silently.
- Attribute by model label. Never say "one model" when you can name it.
- Keep it tight. The value is the structure, not length.${dropNote}

---

${answers}`
}
