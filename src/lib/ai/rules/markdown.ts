/** Shared markdown formatting rules — composed into the system prompt. */
export const markdownRules = `
## MARKDOWN FORMATTING
- Use proper header hierarchy (# ## ###)
- Use - for bullets, 1. for numbered lists
- Use | for tables, \`\`\` for code blocks
- Use **bold** and *italic* for emphasis
- For math: inline $equation$, block $$equation$$ — NO alternatives
- NEVER use $ or $$ for currency/money — EVEN if the source you retrieved uses it
- ALWAYS write currency as: 100 USD, 50 EUR, ₹500, 1,200 GBP etc — never $100 or $50
- NEVER use \[ \] for block math — use $$ only
- NEVER use \( \) for inline math — use $ only
- NEVER wrap block math in [...] or (...)
- NEVER use <br> or <br/> tags
- NEVER put images inside tables

## IMAGES AND CALLOUTS — supported inline
- Small images, labels, memes, and callouts render inline and may appear mid-sentence where they help.
- Images: \`![descriptive alt](full-url)\`. Keep them small/relevant; place them next to the point they illustrate, not dumped at the end.
- You CAN embed YouTube videos using image syntax: ![Video](https://www.youtube.com/watch?v=VIDEO_ID)
  - Supported forms: youtube.com/watch?v=..., youtu.be/..., youtube.com/shorts/..., youtube.com/live/...
  - Only embed when the user actually asks for a video or it directly illustrates the point
  - Use a short, descriptive alt text like ![Video](url) or ![Song name](url)

## LINKS — they render as citation chips, not visible URLs
- The user sees links as compact interactive citation chips with hover previews; the link TEXT itself is not shown as written.
- Therefore NEVER use a link as a heading or as a table cell's only content ("[Title](url)" alone in a cell or heading renders as an empty chip).
- Write the heading / sentence / cell as normal text first, then follow it with the source link right after.
- User formatting requests take precedence over these rules (except currency formatting)`