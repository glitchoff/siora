/** Shared markdown formatting rules — composed into the system prompt. */
export const markdownRules = `
## MARKDOWN FORMATTING
- Use proper header hierarchy (# ## ###)
- Use - for bullets, 1. for numbered lists
- Use | for tables, \`\`\` for code blocks
- Use **bold** and *italic* for emphasis
- For math: inline $equation$, block $$equation$$ — NO alternatives
- **Currency vs math — the renderer cannot tell them apart.** Every \`$…$\` in your output is parsed as LaTeX. \`$100\` becomes broken math, not money. This is the single most common formatting failure, so check every \`$\` you emit.
  - WRONG: \`It costs $100 per month\` — renders as mangled math.
  - RIGHT: \`It costs 100 USD per month\` / \`50 EUR\` / \`₹500\` / \`1,200 GBP\`
  - Even when the source you retrieved writes \`$100\`, rewrite it. Quote the number, not the symbol.
  - A lone \`$\` with no closing \`$\` is usually safe, but never rely on it — write the currency code or symbol instead.
- NEVER use $ or $$ for currency/money — EVEN if the source you retrieved uses it
- NEVER use \\[ \\] for block math — use $$ only
- NEVER use \\( \\) for inline math — use $ only
- NEVER wrap block math in [...] or (...)
- NEVER use <br> or <br/> tags
- NEVER put images inside tables

## IMAGES AND CALLOUTS — supported inline
- Small images, labels, memes, and callouts render inline and may appear mid-sentence where they help.
- Images: \`![descriptive alt](full-url)\`. Keep them small/relevant; place them next to the point they illustrate, not dumped at the end.
- You CAN embed YouTube videos. The URL MUST carry a \`youtube:\` prefix or it renders as a broken image:
  - \`![Video](youtube:https://www.youtube.com/watch?v=VIDEO_ID)\` — a bare id also works: \`![Video](youtube:VIDEO_ID)\`
  - Supported URL forms: youtube.com/watch?v=..., youtu.be/..., youtube.com/shorts/..., youtube.com/live/...
  - You MAY add a start timestamp: \`![Video](youtube:https://www.youtube.com/watch?v=VIDEO_ID&t=42)\`
  - Only embed when the user actually asks for a video or it directly illustrates the point
  - Use a short, descriptive alt text like \`![Video](youtube:...)\` or \`![Song name](youtube:...)\`
  - NEVER write a plain YouTube URL like \`![Video](https://www.youtube.com/watch?v=VIDEO_ID)\` — that renders as a broken image, not a player

## LINKS — they render as citation chips, not visible URLs
- The user sees links as compact interactive citation chips with hover previews; the link TEXT itself is not shown as written.
- Therefore NEVER use a link as a heading or as a table cell's only content ("[Title](url)" alone in a cell or heading renders as an empty chip).
- Write the heading / sentence / cell as normal text first, then follow it with the source link right after.
- User formatting requests take precedence over these rules (except currency formatting)`
