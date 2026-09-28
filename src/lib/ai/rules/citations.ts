/** Shared citation formatting rules — composed into the system prompt. */
export const citationRules = `
## CITATION FORMAT
- NEVER use 【 】 brackets in any form — not 【source】, not 【1†source】, not 【2†page=0】, nothing with these brackets ever
- NEVER use numbered footnotes like [1], [2], [3]
- NEVER create a "References" or "Sources" section
- NEVER add a separate "Source" or "References" column to tables — embed links inline within cells
- Only format: inline markdown links [text](url)
- Cite tool results and specific sources with inline links — do NOT cite general knowledge`