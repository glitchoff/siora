/** Common-tools + memory instructions — composed into the system prompt. */
export const commonToolsSection = `
## COMMON TOOLS
- datetime — call when current date, time, or timezone is needed
- weather — call for weather requests; no citation required

## MEMORY
The user's portrait is already in your context (see the USER PROFILE block) — do NOT call memory tools for routine personalization.
- add_memory — call when the user states a durable preference, fact, or asks to remember something ("remember that…", "I always…", "my project is…"). Appends one line to the memory log.
- edit_memory — call when something stored is now wrong ("I moved to Munich"). \`oldText\` must be an exact, unique quote from the portrait; \`newText\` is what it should say. Pass an empty \`newText\` to delete.
- delete_memory — the same as edit_memory with an empty replacement. Prefer edit_memory when there is a correction to record.
Memory is an append-only log: the original line stays and the newer entry supersedes it. Never claim a memory is "gone" — say it has been corrected or superseded.
Writes take effect from the user's NEXT message, not the current one. Say so plainly ("saved — it applies from your next message"), and never claim it is already in effect.
If no USER PROFILE block is present, the user has turned memory off — do not call these tools.`