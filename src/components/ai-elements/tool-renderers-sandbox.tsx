"use client";

import { Download, ExternalLink, Eye, Loader2 } from "lucide-react";
import { Badge } from "#/components/ui/badge";
import { registerToolRenderer } from "#/lib/ai/tool-registry";
import { formatSize, getFileMeta } from "#/lib/files/preview";
import { useChatStore } from "#/lib/stores/chat";
import { useFilePreviewStore } from "#/lib/stores/file-preview";
import {
	Artifact,
	ArtifactAction,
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

	const openPreview = useFilePreviewStore((s) => s.openPreview);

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

	return (
		<Artifact className="not-prose my-3">
			<ArtifactHeader>
				<div className="flex min-w-0 flex-1 items-center gap-2.5">
					<div className="shrink-0 text-muted-foreground">
						<Icon className="size-4" />
					</div>
					<ArtifactTitle className="truncate">{filename}</ArtifactTitle>
					{ext && (
						<Badge
							variant="secondary"
							className="shrink-0 uppercase text-[10px] px-1.5 py-0"
						>
							{ext}
						</Badge>
					)}
					{sizeBytes != null && (
						<span className="shrink-0 text-[11px] text-muted-foreground">
							{formatSize(sizeBytes)}
						</span>
					)}
				</div>
				<ArtifactActions>
					{/* Every action here needs a URL; without one the links would be
              dead and openPreview has nothing to show. */}
					{url ? (
						<>
							<ArtifactAction tooltip="Open in new tab" label="Open in new tab">
								<a href={url} target="_blank" rel="noopener noreferrer">
									<ExternalLink className="size-4" />
								</a>
							</ArtifactAction>
							<ArtifactAction tooltip="Download" label="Download">
								<a href={url} download={filename}>
									<Download className="size-4" />
								</a>
							</ArtifactAction>
							<ArtifactAction
								tooltip="Preview"
								label="Preview"
								onClick={() =>
									openPreview(
										url,
										filename,
										sizeBytes,
										useChatStore.getState().currentId,
									)
								}
								variant="default"
								className="size-8 p-0 text-primary-foreground hover:text-primary-foreground"
							>
								<Eye className="size-4" />
							</ArtifactAction>
						</>
					) : null}
				</ArtifactActions>
			</ArtifactHeader>
		</Artifact>
	);
});
