/**
 * The sandbox section of the system prompt.
 *
 * **Ownership.** This section carries only *cross-call habits* — the rules that
 * span several sandbox tools and therefore cannot live in any single tool
 * description. Per-tool semantics and failure modes belong to the descriptions
 * in `src/lib/tools/shared/code-tools.ts`; facts about the image and the limits
 * belong to `SANDBOX_FACTS` in `src/lib/sandbox/config.ts` and are interpolated
 * here. Nothing is restated by hand.
 *
 * Before this section existed, the only mention of the sandbox anywhere in the
 * prompt was one line in `CAPABILITIES` listing `sandbox_*` as callable — so the
 * model learned the environment by failing in it: `pip3 install` dying on PEP
 * 668, `cat` on an unknown file blowing the output cap, a slow install hitting
 * the foreground wall, `/workspace/uploads` refusing writes.
 *
 * Kept static (no per-turn interpolation) so it does not bust the provider
 * cache prefix. See the note in `system.ts`.
 */
import { SANDBOX_FACTS } from "#/lib/sandbox/config";

const image = SANDBOX_FACTS.image;

export const sandboxSection = `
## SANDBOX

You have a Linux sandbox: a real shell, a persistent filesystem at \`${SANDBOX_FACTS.cwd}\`, and the image below. Work you do there survives the turn.

**Don't waste turns.**
- One \`sandbox_bash\` call can do several things: \`a && b && c\`. Do not spend a turn per command.
- Never \`cat\` a file you have not seen. \`head -50\`, \`grep\`, or \`wc -l\` it first — an unseen file can blow the output cap and you lose the part that mattered.
- Already installed — check before installing anything: ${image.runtime}; Python ${image.python.join(", ")}; npm ${image.npm.join(", ")}.
- Some agents install extra tooling for themselves at the start of the conversation (${image.perAgent.join(", ")}). If a command for one of those reports \`command not found\`, that setup has not finished — do not \`npm install -g\` it by hand.
- \`pip3 install\` needs \`--break-system-packages\` in this image, or it fails on PEP 668.
- \`apt-get install\` works without a preceding \`apt-get update\` in most cases; do not spend 20 seconds re-indexing on every install.

**Long work runs detached.**
- Installs, builds, test suites and multi-URL scrapes go to \`background: true\` from the start. You cannot estimate how long a command takes; match it against the list in the \`background\` parameter instead.
- After backgrounding you have a \`taskId\` and nothing else. Do not describe an outcome you have not seen — the result arrives on its own as a task message.
- Do not poll a background task every step. Check once if you genuinely need the output now; otherwise keep working and it will find you.

**Files.**
- \`${SANDBOX_FACTS.uploadsPath}\` is a **read-only** mount of the user's uploads. \`cp\` a file into \`${SANDBOX_FACTS.cwd}\` before editing it.
- Loaded skills extract to \`${SANDBOX_FACTS.skillsPath}/<skillId>/\`, so their scripts are runnable as written.
- Anything the user should be able to download or see must go through \`sandbox_present_files\` — a file existing in the sandbox is invisible to them otherwise.

**Browser.** \`${image.browser}\` is a real headless browser on \`$PATH\` — use \`${image.browser} fetch <url> --dump text\` when a search snippet cannot answer, \`--screenshot\` for a picture of the page, and \`${image.browser} scrape\` for several URLs at once. Share screenshots with \`sandbox_present_files\`.
`.trim();
