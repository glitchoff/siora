"use client";

import { Download, FileText, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Markify } from "#/components/markify/config";

/**
 * Markdown comes from a file the model wrote in a sandbox — untrusted input.
 * The Markify component map already drops `<script>`, but strip the inline
 * event handlers too rather than relying on a single layer.
 */
function stripScripts(markdown: string): string {
	return markdown
		.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
		.replace(/<script\b[^>]*\/>/gi, "")
		.replace(/\son\w+="[^"]*"/gi, "")
		.replace(/\son\w+='[^']*'/gi, "")
		.replace(/\son\w+=[^\s>]+/gi, "");
}

// Cap markdown previews — parsing + rendering multi-MB documents janks the main
// thread for seconds, and nobody scrolls through that in a side panel.
const MAX_PREVIEW_CHARS = 1024 * 1024;

/** Cuts to the cap without leaving an unclosed code fence behind. */
function truncateMarkdown(markdown: string) {
	if (markdown.length <= MAX_PREVIEW_CHARS) {
		return { preview: markdown, truncated: false };
	}
	let cut = markdown.slice(0, MAX_PREVIEW_CHARS);
	const fence = (cut.match(/```/g) ?? []).length;
	if (fence % 2 === 1) cut += "\n```";
	return { preview: cut, truncated: true };
}

export function MarkdownViewer({
	url,
	filename,
}: {
	url: string;
	filename: string;
}) {
	const [markdown, setMarkdown] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(true);
	const [truncated, setTruncated] = useState(false);

	useEffect(() => {
		// Callers key this component by url — a new file remounts with fresh
		// state, so the effect only fetches (no synchronous setState here).
		let cancelled = false;

		fetch(url)
			.then((res) => {
				if (!res.ok) throw new Error(`Failed to load (${res.status})`);
				return res.text();
			})
			.then((text) => {
				if (cancelled) return;
				const { preview, truncated: wasTruncated } = truncateMarkdown(
					stripScripts(text),
				);
				setTruncated(wasTruncated);
				setMarkdown(preview);
			})
			.catch((err) => {
				if (!cancelled) setError(err.message ?? "Failed to load markdown");
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});

		return () => {
			cancelled = true;
		};
	}, [url]);

	if (loading) {
		return (
			<div className="flex h-full items-center justify-center">
				<Loader2 className="size-6 animate-spin text-muted-foreground" />
			</div>
		);
	}

	if (error) {
		return (
			<div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
				<FileText className="size-10 text-muted-foreground" />
				<p className="text-sm text-muted-foreground">{error}</p>
			</div>
		);
	}

	return (
		<div className="thin-scrollbar h-full overflow-auto">
			<div className="mx-auto max-w-3xl px-5 py-6 sm:px-6 sm:py-8">
				<Markify
					spacing="compact"
					className="text-[15px] leading-[26px] font-normal [&>*:first-child]:mt-0 [&>*:last-child]:mb-0"
				>
					{markdown ?? ""}
				</Markify>
				{truncated && (
					<div className="mt-6 flex flex-wrap items-center justify-center gap-3 border-t border-border pt-4 text-xs text-muted-foreground">
						<span>Preview truncated — download to view the full file.</span>
						<a
							href={url}
							download={filename}
							className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 font-medium text-foreground transition-colors hover:bg-accent"
						>
							<Download className="size-3" />
							Download
						</a>
					</div>
				)}
			</div>
		</div>
	);
}
