/**
 * Sandbox config — lifetimes and constraints for the container DO.
 *
 * Ported from siora-chat `workers/sandbox/src/config.ts`, adapted for the
 * Sandbox SDK 1.0 durable_object scheduling policy (timeouts are now set via
 * `container.setInactivityTimeout`, instance type moves into `start()`).
 */

/** Container sleeps this long after the last request. */
export const INACTIVITY_TIMEOUT_MS = 10 * 60 * 1000;

/** Wrap `bash -c` in GNU `timeout`; exit code 124 means it tripped. */
export const COMMAND_TIMEOUT_SEC = 60;

/**
 * Background task limits. A task detaches with `setsid`, so it outlives the
 * tool call that started it and is bounded by these instead of by the turn.
 *
 * The default is 5 minutes: long enough for a build or a scrape, short enough
 * that a forgotten task cannot bill container time for long. At 300s the task
 * also finishes well inside `INACTIVITY_TIMEOUT_MS`, so the idle reaper only
 * bites tasks explicitly given a longer timeout.
 */
export const TASK_DEFAULT_TIMEOUT_SEC = 300;

/** Hard ceiling; a request above this is clamped, not rejected. */
export const TASK_MAX_TIMEOUT_SEC = 3600;

/**
 * Concurrent tasks per thread. `standard-1` is 4 GiB and still serves the
 * foreground `sandbox_bash` calls the model makes alongside; three parallel
 * builds already crowd it.
 */
export const MAX_CONCURRENT_TASKS = 3;

/** Where task logs and pid files live inside the container. */
export const TASK_DIR = "/workspace/.tasks";

/**
 * Container instance size passed to `container.start()`.
 *
 * A **custom instance**, not a named type. `standard-1` (the previous value) is
 * 1/2 vCPU / 4 GiB / 8 GB — the memory was generous but the half core was not,
 * and half a core is what makes `pip3 install` and `npm run build` run into the
 * 60s foreground wall. `standard-2` fixes the CPU (1 vCPU) but drags the disk
 * from 8 GB to 12 GB, which we do not need: the image is well under 8 GB.
 *
 * So: `standard-2`'s CPU and memory, `standard-1`'s disk.
 *
 * Billing note — memory and disk bill on **provisioned** size, CPU on **active
 * usage only**. Dropping disk from 12 GB back to 8 GB is a real saving; the
 * vCPU increase only costs when the container is actually working.
 *
 * The `durable_object` policy takes this object directly (camelCase keys —
 * `memoryMib`/`diskMb`; wrangler's snake_case `memory_mib`/`disk_mb` applies
 * only to the legacy `default` policy). Minimums: 1/16 vCPU, 256 MiB, 2000 MB.
 */
export const INSTANCE = {
	vcpu: 1,
	memoryMib: 6144,
	diskMb: 8000,
} as const;

/** Cap tool output fed back to the model (~4k tokens, code ≈ 4 chars/token). */
export const MAX_TOOL_OUTPUT_CHARS = 16_000;

/** 50MB upload limit from siora-chat. */
export const MAX_FILE_SIZE = 50 * 1024 * 1024;

/** GNU `timeout` exit status when the command was killed for exceeding its limit. */
export const TIMEOUT_EXIT_CODE = 124;

/**
 * What the sandbox actually is, in one place.
 *
 * **Every fact about the sandbox has exactly one owner, and this is it.** The
 * tool descriptions in `code-tools.ts` and the `## SANDBOX` section in
 * `src/lib/ai/system.ts` both interpolate from here rather than restating it.
 * The previous arrangement restated the image contents in a tool description
 * and in the guide, and both drifted — the guide still claims the image is
 * trimmed and has no pandas, while the Dockerfile has shipped the full data and
 * PDF stacks for months.
 *
 * If you change the `Dockerfile`, change this block in the same commit.
 */
export const SANDBOX_FACTS = {
	/** Working directory every `sandbox_bash` call starts in. */
	cwd: "/workspace",
	/** Read-only R2 mount of the user's uploads for this thread. */
	uploadsPath: "/workspace/uploads",
	/** Where a loaded skill's folder is extracted. */
	skillsPath: "/workspace/.skills",

	/** Foreground command wall, in seconds. */
	timeoutSec: COMMAND_TIMEOUT_SEC,
	/** Exit status that means "hit the wall", not "the command failed". */
	timeoutExitCode: TIMEOUT_EXIT_CODE,
	/** Default background-task budget, in seconds. */
	taskDefaultSec: TASK_DEFAULT_TIMEOUT_SEC,
	/** Concurrent background tasks allowed per thread. */
	maxConcurrentTasks: MAX_CONCURRENT_TASKS,
	/** `sandbox_present_files` upload ceiling, in MB. */
	maxFileMb: MAX_FILE_SIZE / 1024 / 1024,

	/**
	 * What the image ships. Mirrors the `Dockerfile`; the model is told to check
	 * before installing anything in this list.
	 */
	image: {
		runtime: "Node 24, Python 3, git, curl, ffmpeg",
		python: [
			"pandas",
			"numpy",
			"scipy",
			"matplotlib",
			"scikit-learn",
			"seaborn",
			"statsmodels",
			"reportlab",
			"pypdf",
			"pdfplumber",
			"pdf2image",
			"pikepdf",
			"img2pdf",
			"python-docx",
			"python-pptx",
			"openpyxl",
			"xlsxwriter",
		],
		npm: ["docx", "pptxgenjs"],
		/**
		 * Tools that are NOT in the image and are installed per agent at runtime
		 * by `capabilities.setup`. Listing them here keeps the prompt honest: the
		 * model is told to check before installing, and these are exactly what it
		 * must not try to install by hand.
		 */
		perAgent: ["wrangler (Prototype Deployer)", "vercel (Prototype Deployer)"],
		/** Headless browser on `$PATH` — see `src/skills/obscura/SKILL.md`. */
		browser: "obscura",
	},

	/**
	 * Commands that are reliably slow in this image. The model cannot estimate
	 * durations from first principles, so it is given the verbs instead — a list
	 * it can match against is usable, a "~30 seconds" threshold is not.
	 */
	slowCommands: [
		"pip3 install",
		"npm install",
		"apt-get install",
		"npm run build",
		"tsc",
		"vite build",
		"obscura scrape",
		"ffmpeg",
	],
} as const;
