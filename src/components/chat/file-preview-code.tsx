// biome-ignore-all lint/security/noDangerouslySetInnerHtml: every injection here is shiki's codeToHtml output from a pinned highlighter, never user HTML.
"use client";

import { cn } from "cn";
import { Download, FileCode, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { createHighlighter, type Highlighter } from "shiki";
import { formatSize } from "#/lib/files/preview";
import { useFilePreviewStore } from "#/lib/stores/file-preview";

const SHIKI_LANG_MAP: Record<string, string> = {
	js: "javascript",
	mjs: "javascript",
	jsx: "jsx",
	ts: "typescript",
	tsx: "tsx",
	py: "python",
	ipynb: "python",
	json: "json",
	css: "css",
	xml: "xml",
	yaml: "yaml",
	yml: "yaml",
	sql: "sql",
	graphql: "graphql",
	gql: "graphql",
	ini: "ini",
	env: "ini",
	toml: "ini",
	cfg: "ini",
	conf: "ini",
	properties: "ini",
	editorconfig: "ini",
	makefile: "makefile",
	dockerfile: "dockerfile",
	tex: "latex",
	rss: "xml",
	md: "markdown",
	txt: "plaintext",
	c: "c",
	h: "c",
	cpp: "cpp",
	cc: "cpp",
	cxx: "cpp",
	hpp: "cpp",
	hh: "cpp",
	rs: "rust",
	go: "go",
	java: "java",
	kt: "kotlin",
	rb: "ruby",
	php: "php",
	swift: "swift",
	cs: "csharp",
	sh: "bash",
	bash: "bash",
	zsh: "bash",
	html: "html",
	htm: "html",
};

function getLang(filename: string): string {
	const ext = filename.split(".").pop()?.toLowerCase() ?? "";
	return SHIKI_LANG_MAP[ext] ?? "plaintext";
}

// One highlighter for the whole app: WASM + themes load once, grammars are
// added on demand and stay warm across file opens. codeToHtml() would rebuild
// this per open — the single biggest source of preview lag.
let highlighterPromise: Promise<Highlighter> | null = null;
const loadedLangs = new Set<string>();

async function highlight(code: string, lang: string): Promise<string> {
	if (!highlighterPromise) {
		highlighterPromise = createHighlighter({
			themes: ["github-dark"],
			langs: ["plaintext"],
		});
	}
	const highlighter = await highlighterPromise;
	if (!loadedLangs.has(lang)) {
		try {
			await highlighter.loadLanguage(
				lang as Parameters<typeof highlighter.loadLanguage>[0],
			);
			loadedLangs.add(lang);
		} catch {
			// Unknown grammar — fall back to plain text rather than failing.
			lang = "plaintext";
			loadedLangs.add(lang);
		}
	}
	return highlighter.codeToHtml(code, { lang, theme: "github-dark" });
}

// Highlight at most this much — beyond it the file renders as a truncated
// preview with a download affordance. Full-file highlighting of a multi-MB log
// freezes the main thread for seconds.
const MAX_PREVIEW_LINES = 1500;
const MAX_PREVIEW_CHARS = 256 * 1024;

function truncate(code: string) {
	const lines = code.split("\n");
	let preview = lines.slice(0, MAX_PREVIEW_LINES).join("\n");
	if (preview.length > MAX_PREVIEW_CHARS) {
		preview = preview.slice(0, MAX_PREVIEW_CHARS);
	}
	const truncated =
		lines.length > MAX_PREVIEW_LINES || code.length > MAX_PREVIEW_CHARS;
	return { preview, truncated };
}

export function CodeViewer({
	url,
	filename,
}: {
	url: string;
	filename: string;
}) {
	const [html, setHtml] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(true);
	const [truncated, setTruncated] = useState(false);
	const [sizeBytes, setSizeBytes] = useState<number | null>(null);
	const wrap = useFilePreviewStore((s) => s.wrap);

	const lang = getLang(filename);

	useEffect(() => {
		// Callers key this component by url — a new file remounts with fresh
		// state, so the effect only fetches (no synchronous setState here).
		let cancelled = false;

		fetch(url)
			.then((res) => {
				if (!res.ok) throw new Error(`Failed to load (${res.status})`);
				return res.text();
			})
			.then(async (code) => {
				if (cancelled) return;
				const { preview, truncated: wasTruncated } = truncate(code);
				setTruncated(wasTruncated);
				setSizeBytes(new Blob([code]).size);
				const highlighted = await highlight(preview, lang);
				if (!cancelled) setHtml(highlighted);
			})
			.catch((err) => {
				if (!cancelled) setError(err.message ?? "Failed to load file");
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});

		return () => {
			cancelled = true;
		};
	}, [url, lang]);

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
				<FileCode className="size-10 text-muted-foreground" />
				<p className="text-sm text-muted-foreground">{error}</p>
			</div>
		);
	}

	return (
		<div className="thin-scrollbar h-full overflow-auto">
			<div
				className={cn(
					"min-h-full p-4 font-mono text-sm leading-relaxed",
					"[&_pre]:!bg-transparent [&_pre]:!p-0 [&_pre]:!m-0",
					"[&_code]:!font-mono [&_code]:!text-sm",
					wrap &&
						"[&_pre]:!whitespace-pre-wrap [&_pre]:!break-words [&_code]:!whitespace-pre-wrap [&_code]:!break-words",
				)}
				dangerouslySetInnerHTML={{ __html: html ?? "" }}
			/>
			{truncated && (
				<div className="flex flex-wrap items-center justify-center gap-3 border-t border-border px-4 py-3 text-xs text-muted-foreground">
					<span>
						Showing the first {MAX_PREVIEW_LINES.toLocaleString()} lines
						{sizeBytes != null ? ` of ${formatSize(sizeBytes)}` : ""} — download
						to view the full file.
					</span>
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
	);
}
