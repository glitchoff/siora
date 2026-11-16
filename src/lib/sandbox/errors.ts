/**
 * Sandbox error shape — one owner of every sandbox failure.
 *
 * Every failure from a container or Files call maps to exactly one
 * `SandboxError` shape here, at the moment it is caught. Nothing downstream
 * re-formats it: the DO returns it, `SandboxSession` passes it through, and
 * the tools surface it unchanged. That keeps the model-visible message and
 * the machine-readable `code` in one place instead of scattered string
 * literals like `{ error: "File not found" }`.
 */
import { SandboxFileError } from "@cloudflare/sandbox";

export interface SandboxError {
	code: string;
	message: string;
	retryable: boolean;
}

/**
 * Known errno handling. `SandboxFileError` is a structural interface in the
 * SDK's types, but `SandboxFileError.is()` is the supported check — it also
 * recognizes values crossed through JSRPC, where `instanceof` would fail.
 */
const FILE_CODE_MESSAGES: Record<string, string> = {
	ENOENT: "File not found",
	EACCES: "Permission denied",
	EPERM: "Permission denied",
	EEXIST: "Already exists",
	EISDIR: "Is a directory",
	ENOTDIR: "Not a directory",
};

/** Map any thrown value from a container/Files call into a SandboxError. */
export function fromFileError(err: unknown, path: string): SandboxError {
	if (SandboxFileError.is(err)) {
		const label = FILE_CODE_MESSAGES[err.code];
		if (label) {
			// ENOSPC is about the sandbox as a whole, not the path.
			const message =
				err.code === "ENOSPC" ? "No space left in sandbox" : `${label}: ${path}`;
			return { code: err.code, message, retryable: false };
		}
		// Unknown errno (or "UNKNOWN"): the SDK's detail is the best description.
		return {
			code: err.code,
			message: err.message || "Unknown sandbox error",
			retryable: true,
		};
	}

	// Not a SandboxFileError — an API/container failure or something unexpected.
	// Read a `code` property defensively; only trust it if it looks like an errno.
	const code =
		typeof err === "object" &&
		err !== null &&
		"code" in err &&
		typeof (err as { code: unknown }).code === "string"
			? (err as { code: string }).code
			: "SANDBOX_ERROR";
	const message =
		err instanceof Error && err.message
			? err.message
			: "Unknown sandbox error";
	return { code, message, retryable: true };
}

/** Map a failed exec result into a SandboxError. */
export function fromExec(
	code: number | null,
	stderr: string,
	timeoutExitCode = 124,
): SandboxError {
	if (code === timeoutExitCode) {
		return {
			code: "TIMEOUT",
			message: "Command exceeded the time limit",
			retryable: true,
		};
	}
	return {
		code: `EXIT_${code ?? "UNKNOWN"}`,
		message: stderr.trim() || "Command failed",
		retryable: false,
	};
}

/** True when a value is a SandboxError (shape check, not instanceof). */
export function isSandboxError(value: unknown): value is SandboxError {
	return (
		typeof value === "object" &&
		value !== null &&
		typeof (value as SandboxError).code === "string" &&
		typeof (value as SandboxError).message === "string" &&
		typeof (value as SandboxError).retryable === "boolean"
	);
}
