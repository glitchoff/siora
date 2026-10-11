"use client";

import DataEditor, {
	type GridCell,
	GridCellKind,
	type GridColumn,
	getDefaultTheme,
	type Item,
} from "@glideapps/glide-data-grid";
import "@glideapps/glide-data-grid/dist/index.css";
import { cn } from "cn";
import {
	Check,
	Copy,
	Download,
	FileSpreadsheet,
	Loader2,
	Search,
	X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTheme } from "#/components/theme-provider";

const MAX_PREVIEW_ROWS = 5000;

function parseDelimited(text: string, delimiter: "," | "\t"): string[][] {
	const rows: string[][] = [];
	let current = "";
	let row: string[] = [];
	let inQuotes = false;

	for (let i = 0; i < text.length; i++) {
		const char = text[i];
		const next = text[i + 1];

		if (inQuotes) {
			if (char === '"' && next === '"') {
				current += '"';
				i++;
			} else if (char === '"') {
				inQuotes = false;
			} else {
				current += char;
			}
		} else {
			if (char === '"') {
				inQuotes = true;
			} else if (char === delimiter) {
				row.push(current.trim());
				current = "";
			} else if (char === "\n" || char === "\r") {
				if (char === "\r" && next === "\n") i++;
				row.push(current.trim());
				if (row.some((c) => c)) rows.push(row);
				row = [];
				current = "";
				// Early-out: no point tokenizing a 5 MB file just to cap it later.
				if (rows.length >= MAX_PREVIEW_ROWS * 2) return rows;
			} else {
				current += char;
			}
		}
	}
	if (current || row.length) {
		row.push(current.trim());
		if (row.some((c) => c)) rows.push(row);
	}
	return rows;
}

const ACCENT = "#4f46e5";

function gridTheme(mode: "light" | "dark") {
	const dark = mode === "dark";
	return {
		...getDefaultTheme(),
		accentColor: ACCENT,
		accentFg: "#ffffff",
		bgCell: dark ? "#0b1220" : "#ffffff",
		bgHeader: dark ? "#0f172a" : "#f1f5f9",
		bgHeaderHasFocus: dark ? "#111c33" : "#e9eef5",
		bgRow: dark ? "#0b1220" : "#ffffff",
		textDark: dark ? "#e2e8f0" : "#1e293b",
		textHeader: dark ? "#94a3b8" : "#475569",
		borderColor: dark ? "#1e293b" : "#e2e8f0",
		horizontalBorderColor: dark ? "#1e293b" : "#e2e8f0",
		cellHorizontalPadding: 10,
		cellVerticalPadding: 6,
	};
}

export function CsvViewer({
	url,
	filename,
}: {
	url: string;
	filename?: string;
}) {
	const { mode } = useTheme();
	const [rows, setRows] = useState<string[][] | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [loading, setLoading] = useState(true);
	const [search, setSearch] = useState("");
	const [copied, setCopied] = useState(false);

	const isTsv = filename?.toLowerCase().endsWith(".tsv") ?? false;
	const delimiter = isTsv ? "\t" : ",";

	useEffect(() => {
		let cancelled = false;

		fetch(url)
			.then((res) => {
				if (!res.ok) throw new Error(`Failed to load (${res.status})`);
				return res.text();
			})
			.then((text) => {
				if (cancelled) return;
				setRows(parseDelimited(text, delimiter));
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
	}, [url, delimiter]);

	const filteredRows = useMemo(() => {
		if (!rows || !search.trim()) return rows;
		const q = search.toLowerCase();
		const filtered = rows.filter((row) =>
			row.some((cell) => cell.toLowerCase().includes(q)),
		);
		return filtered.length > 0 ? filtered : rows;
	}, [rows, search]);

	// Cap what's shown so the data editor doesn't try to render the whole file
	// (virtualized, but the array still has to exist) — say so in the toolbar.
	const shownRows = useMemo(
		() => filteredRows?.slice(0, MAX_PREVIEW_ROWS),
		[filteredRows],
	);
	const hiddenRowCount = (filteredRows?.length ?? 0) - (shownRows?.length ?? 0);

	const header = shownRows?.[0] ?? [];
	const body = shownRows?.slice(1) ?? [];
	const totalRows = (filteredRows?.length ?? 0) - 1;
	const isFiltered = search.trim().length > 0;

	// Give each column a width derived from its longest header cell so values
	// aren't hidden behind a tiny default; hard-cap to keep the header readable.
	const columns = useMemo<GridColumn[]>(
		() =>
			header.map((label, i) => ({
				id: `col-${i}`,
				title: label || "—",
				width: Math.min(340, Math.max(90, Math.min(label.length, 40) * 8 + 24)),
			})),
		[header],
	);

	const getCellContent = useMemo(
		() =>
			(cell: Item): GridCell => {
				const [col, row] = cell;
				if (row >= body.length)
					return {
						kind: GridCellKind.Text,
						data: "",
						displayData: "",
						allowOverlay: false,
					};
				const value = body[row][col] ?? "";
				return {
					kind: GridCellKind.Text,
					data: value,
					displayData: value,
					readonly: true,
					allowOverlay: false,
				};
			},
		[body],
	);

	const handleCopy = async () => {
		if (!filteredRows) return;
		try {
			const text = filteredRows.map((r) => r.join(delimiter)).join("\n");
			await navigator.clipboard.writeText(text);
			setCopied(true);
			setTimeout(() => setCopied(false), 2000);
		} catch {
			// Clipboard blocked (insecure context / denied permission) — the
			// download button is the fallback.
		}
	};

	const handleDownload = () => {
		if (!filteredRows) return;
		const text = filteredRows.map((r) => r.join(delimiter)).join("\n");
		const blob = new Blob([text], { type: "text/csv" });
		const href = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = href;
		a.download = filename ?? "data.csv";
		a.click();
		URL.revokeObjectURL(href);
	};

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
				<FileSpreadsheet className="size-10 text-muted-foreground" />
				<p className="text-sm text-muted-foreground">{error}</p>
			</div>
		);
	}

	if (!shownRows || shownRows.length === 0) {
		return (
			<div className="flex h-full items-center justify-center">
				<p className="text-sm text-muted-foreground">Empty CSV</p>
			</div>
		);
	}

	return (
		<div className="flex h-full flex-col">
			<div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-muted/30 px-3 py-2">
				<div className="relative min-w-40 flex-1">
					<Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
					<input
						type="text"
						value={search}
						onChange={(e) => setSearch(e.target.value)}
						placeholder="Search rows…"
						aria-label={`Search rows in ${filename ?? "CSV"}`}
						className="w-full rounded-md border border-border bg-background py-1.5 pr-8 pl-8 text-xs text-foreground placeholder:text-muted-foreground/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
					/>
					{search && (
						<button
							type="button"
							onClick={() => setSearch("")}
							aria-label="Clear row search"
							className="absolute top-1/2 right-1 flex size-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
						>
							<X className="size-3" />
						</button>
					)}
				</div>

				<div className="ml-auto flex items-center gap-1">
					<span className="mr-1 text-[11px] tabular-nums text-muted-foreground">
						{isFiltered
							? `${totalRows} match${totalRows !== 1 ? "es" : ""}`
							: `${totalRows} row${totalRows !== 1 ? "s" : ""}`}
						{hiddenRowCount > 0 &&
							` · first ${MAX_PREVIEW_ROWS.toLocaleString()} shown`}
					</span>

					<button
						type="button"
						onClick={handleCopy}
						aria-label="Copy table to clipboard"
						title={copied ? "Copied" : "Copy to clipboard"}
						className="inline-flex size-8 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
					>
						{copied ? (
							<Check className="size-3.5 text-success" />
						) : (
							<Copy className="size-3.5" />
						)}
					</button>

					<button
						type="button"
						onClick={handleDownload}
						aria-label="Download table as CSV"
						title="Download as CSV"
						className="inline-flex size-8 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
					>
						<Download className="size-3.5" />
					</button>
				</div>
			</div>

			<div className="min-h-0 flex-1">
				<DataEditor
					columns={columns}
					rows={body.length}
					getCellContent={getCellContent}
					getCellsForSelection={true}
					rowMarkers="number"
					rowSelect="multi"
					columnSelect="multi"
					headerHeight={32}
					rowHeight={30}
					theme={gridTheme(mode)}
					className={cn("h-full w-full", mode === "dark" && "glide-dark")}
				/>
			</div>
		</div>
	);
}
