"use client";

import { Download, Eye, Loader2 } from "lucide-react";
import { Button } from "#/components/ui/button";
import { registerToolRenderer } from "#/lib/ai/tool-registry";
import { formatSize, getFileMeta } from "#/lib/files/preview";
import { useChatStore } from "#/lib/stores/chat";
import { useFilePreviewStore } from "#/lib/stores/file-preview";
import { cn } from "#/lib/utils";
import {
	Artifact,
	ArtifactActions,
	ArtifactHeader,
	ArtifactTitle,
} from "./artifact";
import { isLoading, out } from "./tool-part-utils";

registerToolRenderer("sandbox_present_files", ({ part }) => {
	const o = out(part) as {
		url?: string;
		filename?: string;
		key?: string;
		sizeBytes?: number;
	} | null;
	const loading = isLoading(part);
	const path =
		(part.input as { path?: unknown } | undefined)?.path?.toString() ??
		undefined;
	const filename = o?.filename ?? path?.split("/").pop() ?? "file";
	const url = o?.url;
	const sizeBytes = o?.sizeBytes;
	const { ext, icon: Icon } = getFileMeta(filename);

	const togglePreview = useFilePreviewStore((s) => s.togglePreview);
	// Highlighted while this exact file is the one on screen. Read above the
	// early returns below — a hook after a conditional return changes hook order.
	const isOpen = useFilePreviewStore((s) => s.open && s.current?.url === url);

	if (loading) {
		return (
			<Artifact className="not-prose my-3">
				<ArtifactHeader>
					<div className="flex items-center gap-2">
						<Loader2 className="size-4 animate-spin text-muted-foreground" />
						<ArtifactTitle>{filename}</ArtifactTitle>
					</div>
				</ArtifactHeader>
			</Artifact>
		);
	}

	if (!url) return null;

	const toggle = () =>
		togglePreview(url, filename, sizeBytes, useChatStore.getState().currentId);

	return (
		<Artifact
			className={cn(
				"not-prose group/my-file my-3 bg-[var(--surface)] transition-[border-color,box-shadow] duration-150",
				"border-[var(--line)]",
				isOpen &&
					"border-[var(--lagoon)]/45 shadow-[0_0_0_1px_var(--lagoon)]/25",
			)}
		>
			<ArtifactHeader
				role="button"
				tabIndex={0}
				aria-pressed={isOpen}
				title={isOpen ? "Close preview" : "Open preview"}
				onClick={toggle}
				onKeyDown={(e) => {
					if (e.key === "Enter" || e.key === " ") {
						e.preventDefault();
						toggle();
					}
				}}
				className="cursor-pointer gap-3 border-b-0 bg-transparent px-3 py-2.5 transition-colors duration-150 hover:bg-[color-mix(in_oklab,var(--lagoon)_6%,transparent)]"
			>
				<div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[color-mix(in_oklab,var(--lagoon)_12%,transparent)] text-[var(--lagoon-deep)] ring-1 ring-[color-mix(in_oklab,var(--lagoon)_25%,transparent)]">
					<Icon className="size-4" />
				</div>

				<div className="flex min-w-0 flex-1 flex-col">
					<ArtifactTitle className="truncate text-[var(--sea-ink)]">
						{filename}
					</ArtifactTitle>
					<span className="truncate text-[11px] text-[var(--sea-ink-soft)] tabular-nums">
						{[
							sizeBytes != null ? formatSize(sizeBytes) : null,
							ext?.toUpperCase(),
						]
							.filter(Boolean)
							.join(" · ")}
					</span>
				</div>

				{isOpen && (
					<span className="hidden shrink-0 items-center gap-1 rounded-full bg-[color-mix(in_oklab,var(--lagoon)_14%,transparent)] px-2 py-0.5 text-[10px] font-medium tracking-wide text-[var(--lagoon-deep)] uppercase sm:inline-flex">
						<Eye className="size-3" />
						Viewing
					</span>
				)}

				{/* Its own target — stop the click from also toggling the preview. */}
				<ArtifactActions
					onClick={(e) => e.stopPropagation()}
					onKeyDown={(e) => e.stopPropagation()}
					className="shrink-0 gap-1"
				>
					<Button
						render={
							<a href={url} download={filename}>
								<Download className="size-3.5" />
								Download
							</a>
						}
						variant="outline"
						size="sm"
						className="h-7 gap-1.5 px-2 text-[0.8rem] text-[var(--sea-ink-soft)] hover:text-[var(--sea-ink)]"
					/>
				</ArtifactActions>
			</ArtifactHeader>
		</Artifact>
	);
});
