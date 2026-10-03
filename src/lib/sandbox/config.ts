/**
 * Sandbox config — lifetimes and constraints for the container DO.
 *
 * Ported from siora-chat `workers/sandbox/src/config.ts`, adapted for the
 * Sandbox SDK 1.0 durable_object scheduling policy (timeouts are now set via
 * `container.setInactivityTimeout`, instance type moves into `start()`).
 */

/** Container sleeps this long after the last request. */
export const INACTIVITY_TIMEOUT_MS = 10 * 60 * 1000

/** Wrap `bash -c` in GNU `timeout`; exit code 124 means it tripped. */
export const COMMAND_TIMEOUT_SEC = 60

/** Container instance size passed to `container.start()`. */
export const INSTANCE = 'standard-1'

/** Cap tool output fed back to the model (~4k tokens, code ≈ 4 chars/token). */
export const MAX_TOOL_OUTPUT_CHARS = 16_000

/** 50MB upload limit from siora-chat. */
export const MAX_FILE_SIZE = 50 * 1024 * 1024