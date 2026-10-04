"use client";

import { cn } from "cn";
import { Download, FileAudio, Loader2 } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import {
	AUDIO_EXTS,
	CODE_EXTS,
	CSV_EXTS,
	formatSize,
	getFileMeta,
	IMAGE_EXTS,
	isTooLarge,
	MARKDOWN_EXTS,
	OFFICE_EXTS,
	TEXT_EXTS,
	VIDEO_EXTS,
} from "#/lib/files/preview";

const CodeViewer = lazy(() =>
	import("#/components/chat/file-preview-code").then((m) => ({
		default: m.CodeViewer,
	})),
);
const CsvViewer = lazy(() =>
	import("#/components/chat/file-preview-csv").then((m) => ({
		default: m.CsvViewer,
	})),
);
const MarkdownViewer = lazy(() =>
	import("#/components/chat/file-preview-markdown").then((m) => ({
		default: m.MarkdownViewer,
	})),
);

function ViewerFallback() {
	return (
		<div className="flex h-full items-center justify-center">
			<Loader2 className="size-6 animate-spin text-muted-foreground" />
		</div>
	);
}

/** Decode-and-fade entrance — no flash of broken partial paint on big images. */
function ImagePreview({ url, alt }: { url: string; alt: string }) {
	const [loaded, setLoaded] = useState(false);
	return (
		<div className="relative flex h-full items-center justify-center p-4 sm:p-6">
			{!loaded && (
				<div className="absolute inset-4 animate-pulse rounded-md bg-muted/50 sm:inset-6" />
			)}
			<img
				src={url}
				alt={alt}
				decoding="async"
				onLoad={() => setLoaded(true)}
				className={cn(
					"max-h-full max-w-full rounded-md object-contain shadow-md transition-opacity duration-300",
					loaded ? "opacity-100" : "opacity-0",
				)}
			/>
		</div>
	);
}

function DownloadPrompt({
	filename,
	url,
	reason,
}: {
	filename: string;
	url: string;
	reason: string;
}) {
	const { icon: Icon } = getFileMeta(filename);
	return (
		<div className="flex h-full flex-col items-center justify-center gap-5 p-8 text-center">
			<div className="flex size-16 items-center justify-center rounded-2xl border border-border bg-background shadow-xs">
				<Icon className="size-8 text-muted-foreground" />
			</div>
			<div className="max-w-xs space-y-1.5">
				<p className="text-sm font-medium break-all text-foreground">
					{filename}
				</p>
				<p className="text-xs text-muted-foreground">{reason}</p>
			</div>
			<a
				href={url}
				download={filename}
				className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground shadow-xs transition-colors hover:bg-primary/90 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
			>
				<Download className="size-4" />
				Download file
			</a>
		</div>
	);
}

/**
 * Content switcher for the tabbed preview pane. Picks a viewer from the file
 * extension; every branch is keyed by url upstream so switching tabs remounts
 * with fresh state.
 */
export function FilePreviewPanel({
	url,
	filename,
	sizeBytes,
	htmlSourceMode,
}: {
	url: string;
	filename: string;
	sizeBytes?: number;
	htmlSourceMode: boolean;
}) {
	const { ext } = getFileMeta(filename);

	const isImage = IMAGE_EXTS.has(ext);
	const isPdf = ext === "pdf";
	const isHtml = ext === "html" || ext === "htm";
	const isVideo = VIDEO_EXTS.has(ext);
	const isAudio = AUDIO_EXTS.has(ext);
	const isCode = CODE_EXTS.has(ext);
	const isCsv = CSV_EXTS.has(ext);
	const isMarkdown = MARKDOWN_EXTS.has(ext);
	const isOffice = OFFICE_EXTS.has(ext);
	const isText = TEXT_EXTS.has(ext);
	const tooLarge = isTooLarge(sizeBytes);

	if (isImage) return <ImagePreview url={url} alt={filename} />;

	if (isPdf) {
		// The browser's PDF viewer paints its own zoom/print/download toolbar.
		// These OpenPDF-style fragment params ask it to stand down — Chrome
		// honours them inconsistently inside an iframe, so treat this as
		// best-effort rather than a guarantee.
		const src = `${url}#toolbar=0&navpanes=0&scrollbar=1&view=FitH`;
		return (
			<iframe
				src={src}
				title={`${filename} — PDF preview`}
				className="h-full w-full border-0"
			/>
		);
	}

	if (isHtml) {
		return htmlSourceMode ? (
			<Suspense fallback={<ViewerFallback />}>
				<CodeViewer key={url} url={url} filename={filename} />
			</Suspense>
		) : (
			<iframe
				src={url}
				title={`${filename} — HTML preview`}
				className="h-full w-full border-0"
				sandbox="allow-scripts"
			/>
		);
	}

	if (isVideo) {
		return (
			<div className="flex h-full items-center justify-center p-4">
				<video
					src={url}
					controls
					playsInline
					className="max-h-full max-w-full rounded-md shadow-md"
					preload="metadata"
				>
					<track kind="captions" />
					Your browser does not support video playback.
				</video>
			</div>
		);
	}

	if (isAudio) {
		return (
			<div className="flex h-full flex-col items-center justify-center gap-4 p-8">
				<div className="flex size-20 items-center justify-center rounded-2xl border border-border bg-background shadow-xs">
					<FileAudio className="size-10 text-muted-foreground" />
				</div>
				<audio
					src={url}
					controls
					className="w-full max-w-sm"
					preload="metadata"
				>
					<track kind="captions" />
					Your browser does not support audio playback.
				</audio>
			</div>
		);
	}

	if ((isCode || isCsv || isText) && tooLarge) {
		return (
			<DownloadPrompt
				filename={filename}
				url={url}
				reason={`This file is too large to preview (${formatSize(sizeBytes)}).`}
			/>
		);
	}

	if (isCode || isText) {
		return (
			<Suspense fallback={<ViewerFallback />}>
				<CodeViewer key={url} url={url} filename={filename} />
			</Suspense>
		);
	}

	if (isCsv) {
		return (
			<Suspense fallback={<ViewerFallback />}>
				<CsvViewer key={url} url={url} filename={filename} />
			</Suspense>
		);
	}

	if (isMarkdown) {
		return (
			<Suspense fallback={<ViewerFallback />}>
				<MarkdownViewer key={url} url={url} filename={filename} />
			</Suspense>
		);
	}

	if (isOffice) {
		return (
			<iframe
				src={`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}`}
				title={`${filename} — Office preview`}
				className="h-full w-full border-0"
			/>
		);
	}

	return (
		<DownloadPrompt
			filename={filename}
			url={url}
			reason="This file type can't be previewed in the browser."
		/>
	);
}
