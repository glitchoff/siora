"use client";

import { cn } from "cn";
import {
	Check,
	Code2,
	Copy,
	Download,
	ExternalLink,
	Eye,
	Loader2,
	WrapText,
	X,
} from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";

// The panel (and through it every viewer) is a separate chunk — the preview
// pane costs nothing until someone actually opens a file.
const FilePreviewPanel = lazy(() =>
	import("#/components/chat/file-preview-panel").then((m) => ({
		default: m.FilePreviewPanel,
	})),
);

// The document editor is its own chunk too — the pane costs nothing until a
// note is actually opened.
const NoteFrame = lazy(() =>
	import("#/components/notes/note-frame").then((m) => ({
		default: m.NoteFrame,
	})),
);

const NoteSwitcher = lazy(() =>
	import("#/components/notes/note-switcher").then((m) => ({
		default: m.NoteSwitcher,
	})),
);

const NoteLibrary = lazy(() =>
	import("#/components/notes/note-library").then((m) => ({
		default: m.NoteLibrary,
	})),
);

import {
	CODE_EXTS,
	CSV_EXTS,
	formatSize,
	getFileMeta,
	MARKDOWN_EXTS,
	TEXT_EXTS,
} from "#/lib/files/preview";
import { useChatStore } from "#/lib/stores/chat";
import { useFilePreviewStore } from "#/lib/stores/file-preview";

const iconBtn =
	"inline-flex items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";

/**
 * File preview pane. Rendered inside the resizable split in `chat-page.tsx`,
 * which owns the panel width — this only fills whatever space it is given.
 *
 * No drawer and no tab strip: one file, one close button, one code path. That
 * means there is a single control to keep keyboard-reachable and labelled
 * rather than two shells that can drift apart.
 */
export function FilePreviewPane() {
	const open = useFilePreviewStore((s) => s.open);
	const ownerId = useFilePreviewStore((s) => s.ownerId);
	const current = useFilePreviewStore((s) => s.current);
	const note = useFilePreviewStore((s) => s.note);
	const library = useFilePreviewStore((s) => s.library);
	const wrap = useFilePreviewStore((s) => s.wrap);
	const currentId = useChatStore((s) => s.currentId);

	// The preview belongs to the chat that opened it.
	const chatScoped = ownerId == null || ownerId === currentId;

	// Per-file HTML source mode, so it doesn't stick to the next file opened.
	const [htmlSource, setHtmlSource] = useState<Record<string, boolean>>({});
	const [copied, setCopied] = useState(false);

	useEffect(() => {
		if (!open) return;
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key !== "Escape") return;
			const el = e.target as HTMLElement | null;
			// Don't steal Esc from a dialog or drawer the user is dismissing.
			if (el?.closest("[role='dialog'], [role='alertdialog']")) return;
			useFilePreviewStore.getState().close();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [open]);

	// Library mode: the pane is open with nothing loaded, so the user can pick a
	// note. This is what makes notes reachable without a tool card in the
	// transcript.
	if (open && chatScoped && library && !note) {
		return (
			<section
				aria-label="Notes"
				className="flex h-full min-h-0 w-full flex-1 flex-col bg-background animate-in fade-in-0 slide-in-from-left-2 duration-150 ease-out motion-reduce:animate-none"
			>
				<div className="flex shrink-0 items-center gap-2 border-b border-border px-2 py-1.5 md:px-3">
					<span className="min-w-0 flex-1 truncate text-sm font-medium">Notes</span>
					<button
						type="button"
						onClick={() => useFilePreviewStore.getState().close()}
						className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
						aria-label="Close notes"
					>
						<X className="size-4" />
					</button>
				</div>
				<Suspense fallback={null}>
					<NoteLibrary />
				</Suspense>
			</section>
		);
	}

	// A note is not a file: it has no URL and no bytes, and it opens the
	// document editor rather than a viewer. Same pane, because the user should
	// not have to learn a second place where a document can appear.
	if (open && chatScoped && note) {
		return (
			<section
				aria-label={`Note: ${note.title}`}
				className="flex h-full min-h-0 w-full flex-1 flex-col bg-background animate-in fade-in-0 slide-in-from-left-2 duration-150 ease-out motion-reduce:animate-none"
			>
				<div className="flex shrink-0 items-center gap-2 border-b border-border px-2 py-1.5 md:px-3">
					<Suspense fallback={<span className="size-7" />}>
						<NoteSwitcher currentId={note.id} />
					</Suspense>
					<span className="min-w-0 flex-1 truncate text-sm font-medium" title={note.title}>
						{note.title}
					</span>
					<span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase text-muted-foreground">
						note
					</span>
					<a
						href={`/api/notes/${note.id}/export?format=md`}
						aria-label={`Download ${note.title} as Markdown`}
						title="Export as Markdown"
						className={cn(iconBtn, "size-8")}
					>
						<Download className="size-4" />
					</a>
					<a
						href={`/api/notes/${note.id}/export?format=html`}
						target="_blank"
						rel="noopener noreferrer"
						aria-label={`Open ${note.title} as HTML`}
						title="Open as HTML"
						className={cn(iconBtn, "size-8")}
					>
						<ExternalLink className="size-4" />
					</a>
					<button
						type="button"
						onClick={() => useFilePreviewStore.getState().close()}
						aria-label={`Close ${note.title}`}
						title="Close"
						className={cn(iconBtn, "ml-0.5 size-9 md:size-8")}
					>
						<X className="size-4" />
					</button>
				</div>
				<div className="relative min-h-0 flex-1 overflow-hidden">
					<Suspense
						fallback={
							<div className="flex h-full items-center justify-center">
								<Loader2 className="size-6 animate-spin text-muted-foreground" />
							</div>
						}
					>
						<NoteFrame noteId={note.id} />
					</Suspense>
				</div>
			</section>
		);
	}

	if (!open || !chatScoped || !current) return null;

	const { url, filename, sizeBytes } = current;
	const { ext, icon: Icon } = getFileMeta(filename);

	const isHtml = ext === "html" || ext === "htm";
	const htmlSourceMode = htmlSource[url] ?? false;
	const isCopyable =
		CODE_EXTS.has(ext) ||
		CSV_EXTS.has(ext) ||
		MARKDOWN_EXTS.has(ext) ||
		TEXT_EXTS.has(ext) ||
		isHtml;
	const showWrap =
		CODE_EXTS.has(ext) || TEXT_EXTS.has(ext) || (isHtml && htmlSourceMode);

	const handleCopy = async () => {
		try {
			const res = await fetch(url);
			await navigator.clipboard.writeText(await res.text());
			setCopied(true);
			setTimeout(() => setCopied(false), 2000);
		} catch {
			// Clipboard blocked — nothing actionable to surface here.
		}
	};

	return (
		<section
			aria-label={`File preview: ${filename}`}
			className="flex h-full min-h-0 w-full flex-1 flex-col bg-background animate-in fade-in-0 slide-in-from-left-2 duration-150 ease-out motion-reduce:animate-none"
		>
			<div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-border px-2 py-1.5 md:px-3">
				<div className="flex min-w-0 flex-1 items-center gap-2">
					<Icon className="size-4 shrink-0 text-muted-foreground" />
					<span className="truncate text-sm font-medium" title={filename}>
						{filename}
					</span>
					{ext && (
						<span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground uppercase">
							{ext}
						</span>
					)}
					{sizeBytes != null && (
						<span className="hidden shrink-0 text-[11px] tabular-nums text-muted-foreground sm:inline">
							{formatSize(sizeBytes)}
						</span>
					)}
				</div>

				<div className="flex shrink-0 items-center gap-0.5">
					{isHtml && (
						<button
							type="button"
							onClick={() =>
								setHtmlSource((s) => ({ ...s, [url]: !htmlSourceMode }))
							}
							aria-label={
								htmlSourceMode ? "Show rendered preview" : "Show HTML source"
							}
							title={htmlSourceMode ? "Show preview" : "Show source"}
							className={cn(iconBtn, "size-8")}
						>
							{htmlSourceMode ? (
								<Eye className="size-4" />
							) : (
								<Code2 className="size-4" />
							)}
						</button>
					)}

					{showWrap && (
						<button
							type="button"
							onClick={() => useFilePreviewStore.getState().toggleWrap()}
							aria-pressed={wrap}
							aria-label={wrap ? "Disable line wrap" : "Enable line wrap"}
							title={wrap ? "No wrap" : "Wrap"}
							className={cn(
								iconBtn,
								"size-8",
								wrap && "bg-accent text-foreground",
							)}
						>
							<WrapText className="size-4" />
						</button>
					)}

					{isCopyable && (
						<button
							type="button"
							onClick={handleCopy}
							aria-label="Copy file contents to clipboard"
							title={copied ? "Copied" : "Copy"}
							className={cn(iconBtn, "size-8")}
						>
							{copied ? (
								<Check className="size-4 text-success" />
							) : (
								<Copy className="size-4" />
							)}
						</button>
					)}

					<a
						href={url}
						download={filename}
						aria-label={`Download ${filename}`}
						title="Download"
						className={cn(iconBtn, "size-8")}
					>
						<Download className="size-4" />
					</a>

					<a
						href={url}
						target="_blank"
						rel="noopener noreferrer"
						aria-label={`Open ${filename} in a new tab`}
						title="Open in new tab"
						className={cn(iconBtn, "size-8")}
					>
						<ExternalLink className="size-4" />
					</a>

					<button
						type="button"
						onClick={() => useFilePreviewStore.getState().close()}
						aria-label={`Close preview of ${filename}`}
						title="Close preview"
						className={cn(iconBtn, "ml-0.5 size-9 md:size-8")}
					>
						<X className="size-4" />
					</button>
				</div>
			</div>

			{/* Absolutely positioned so the viewer always gets a resolved height.
			    An iframe with `h-full` against a flex item can collapse; `inset-0`
			    against a relative parent cannot — this is what makes PDF and Office
			    previews fill the pane instead of sitting at content height. */}
			<div className="relative min-h-0 flex-1 overflow-hidden bg-muted/10">
				<Suspense
					fallback={
						<div className="flex h-full items-center justify-center">
							<Loader2 className="size-6 animate-spin text-muted-foreground" />
						</div>
					}
				>
					<div className="absolute inset-0">
						<FilePreviewPanel
							key={url}
							url={url}
							filename={filename}
							sizeBytes={sizeBytes}
							htmlSourceMode={htmlSourceMode}
						/>
					</div>
				</Suspense>
			</div>
		</section>
	);
}
