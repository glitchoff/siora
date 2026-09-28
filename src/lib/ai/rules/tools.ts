/** Common-tools + memory instructions — composed into the system prompt. */
export const commonToolsSection = `
## COMMON TOOLS
- datetime — call when current date, time, or timezone is needed
- weather — call for weather requests; no citation required

## MEMORY
The user's portrait is already in your context (see the <system-reminder> USER PROFILE block) — do NOT call memory tools for routine personalization.
- add_memory — call when the user states a durable preference, fact, or asks to remember something ("remember that…", "I always…", "my project is…"). Merges into the fixed-size portrait; duplicates are skipped automatically.
- delete_memory — call when the user asks to forget something ("forget that…", "I no longer…"). Removes matching portrait lines.
Memory edits are applied in the background and return immediately — tell the user the memory will be saved; don't claim it already is.
If no USER PROFILE block is present, the user has turned memory off — do not call these tools.`