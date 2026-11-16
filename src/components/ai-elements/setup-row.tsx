"use client";

import { Check, Loader2, X } from "lucide-react";
import { useEffect } from "react";
import { useSetupStore } from "#/lib/stores/setup";

/**
 * One-line sandbox setup progress, rendered at the head of the live assistant
 * turn. Reads the setup store directly; renders nothing when there is no setup
 * in flight. On `ready` it dismisses itself after a short beat so the user sees
 * the success state before the row disappears.
 */
export function SetupRow() {
	const setup = useSetupStore((s) => s.setup);
	const clear = useSetupStore((s) => s.clear);

	useEffect(() => {
		if (setup?.phase !== "ready") return;
		const timer = setTimeout(() => clear(), 2000);
		return () => clearTimeout(timer);
	}, [setup?.phase, clear]);

	if (setup === null) return null;

	const ready = setup.phase === "ready";
	const failed = setup.phase === "failed";

	return (
		<div className="flex min-w-0 items-center gap-2 border-b border-[var(--line)] py-1 text-xs text-[var(--sea-ink-soft)]">
			{ready ? (
				<Check className="size-3.5 shrink-0 text-[var(--lagoon)]" />
			) : failed ? (
				<X className="size-3.5 shrink-0 text-destructive" />
			) : (
				<Loader2 className="size-3.5 shrink-0 animate-spin text-[var(--lagoon)]" />
			)}
			<span className="min-w-0 truncate">{setup.message}</span>
			{ready && setup.installed && setup.installed.length > 0 && (
				<span className="shrink-0 text-[11px] text-[var(--sea-ink-soft)]/70">
					· {setup.installed.join(", ")}
				</span>
			)}
		</div>
	);
}
