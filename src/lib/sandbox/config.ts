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

/** Container instance size passed to `container.start()`. */
export const INSTANCE = "standard-1";

/** Cap tool output fed back to the model (~4k tokens, code ≈ 4 chars/token). */
export const MAX_TOOL_OUTPUT_CHARS = 16_000;

/** 50MB upload limit from siora-chat. */
export const MAX_FILE_SIZE = 50 * 1024 * 1024;
