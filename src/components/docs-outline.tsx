import { List } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Heading } from "#/lib/headings";

/**
 * Sticky table of contents, in the spirit of fumadocs' `DocsOutline`.
 *
 * Port of fumadocs' `TOCItems` / `TOCItem`: a single continuous SVG path runs
 * down the list, stepping inward and outward with cubic beziers as the heading
 * depth changes. The path is stroked twice — muted for the full length, then
 * primary clipped to the active item's band — and a dot marks the active row.
 *
 * The line's x offset is per-depth (8px for h2, 16px for h3, 24px deeper) and
 * the text is inset further still, which is what produces the staircase.
 */
const BASE = 8;

const lineOffset = (depth: number) =>
	depth <= 2 ? BASE : depth === 3 ? BASE + 8 : BASE + 16;

const itemOffset = (depth: number) =>
	depth <= 2 ? 12 + BASE : depth === 3 ? 24 + BASE : 36 + BASE;

type Band = { top: number; bottom: number; depth: number };

export function DocsOutline({
	headings,
	title = "On this page",
}: {
	headings: Heading[];
	title?: string;
}) {
	const [activeId, setActiveId] = useState<string | null>(null);
	const [bands, setBands] = useState<Band[]>([]);
	const [width, setWidth] = useState(0);
	const [height, setHeight] = useState(0);
	const [path, setPath] = useState("");

	const listRef = useRef<HTMLUListElement>(null);

	/* Track which heading is in view. */
	useEffect(() => {
		if (headings.length === 0) return;

		const elements = headings
			.map((h) => document.getElementById(h.id))
			.filter((el): el is HTMLElement => el !== null);

		if (elements.length === 0) return;

		const visible = new Set<string>();

		const pick = () => {
			/* Prefer the topmost visible heading; fall back to the last one
			   scrolled past so the highlight never blanks out between sections. */
			const first = elements.find((el) => visible.has(el.id));
			if (first) {
				setActiveId(first.id);
				return;
			}
			const scrolled = elements
				.filter((el) => el.getBoundingClientRect().top < 140)
				.pop();
			setActiveId(scrolled?.id ?? elements[0].id);
		};

		const observer = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (entry.isIntersecting) visible.add(entry.target.id);
					else visible.delete(entry.target.id);
				}
				pick();
			},
			{ rootMargin: "-96px 0px -66% 0px", threshold: 0 },
		);

		for (const el of elements) observer.observe(el);
		pick();

		return () => observer.disconnect();
	}, [headings]);

	/* Measure each row's text band, then stitch the path. */
	const compute = useCallback(() => {
		const list = listRef.current;
		if (!list) return;

		const measured: Band[] = [];

		for (const heading of headings) {
			const el = list.querySelector<HTMLElement>(
				`a[href="#${CSS.escape(heading.id)}"]`,
			);
			if (!el) return;

			const styles = getComputedStyle(el);
			measured.push({
				top: el.offsetTop + parseFloat(styles.paddingTop),
				bottom:
					el.offsetTop + el.clientHeight - parseFloat(styles.paddingBottom),
				depth: heading.level,
			});
		}

		if (measured.length !== headings.length) return;

		let d = "";
		let w = 0;
		let h = 0;

		measured.forEach((band, i) => {
			const x = lineOffset(band.depth) + 0.5;
			w = Math.max(x + 8, w);
			h = Math.max(h, band.bottom);

			if (i === 0) {
				d += ` M${x} ${band.top} L${x} ${band.bottom}`;
			} else {
				const prev = measured[i - 1];
				const px = lineOffset(prev.depth) + 0.5;
				d +=
					` C ${px} ${band.top - 4} ${x} ${prev.bottom + 4} ${x} ${band.top}` +
					` L${x} ${band.bottom}`;
			}
		});

		setBands(measured);
		setWidth(w);
		setHeight(h);
		setPath(d);
	}, [headings]);

	useLayoutEffect(() => {
		compute();
	}, [compute]);

	useEffect(() => {
		const list = listRef.current;
		if (!list || typeof ResizeObserver === "undefined") return;
		const ro = new ResizeObserver(compute);
		ro.observe(list);
		window.addEventListener("resize", compute);
		return () => {
			ro.disconnect();
			window.removeEventListener("resize", compute);
		};
	}, [compute]);

	if (headings.length === 0) return null;

	const activeIndex = headings.findIndex((h) => h.id === activeId);
	const active = activeIndex >= 0 ? bands[activeIndex] : undefined;

	return (
		<nav aria-label={title} className="text-sm">
			<h2 className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
				<List className="size-4 shrink-0" aria-hidden="true" />
				{title}
			</h2>

			<div className="relative mt-4">
				{path ? (
					<>
						{/* Muted rail for the full length. */}
						<svg
							aria-hidden="true"
							className="pointer-events-none absolute inset-0 overflow-visible"
							fill="none"
							height={height}
							width={width}
						>
							<path d={path} stroke="var(--outline-rail)" strokeWidth={1} />
						</svg>

						{/* The active band. Clipped with CSS `clip-path` rather than an
						    SVG clipPath so the highlight can transition smoothly
						    between rows instead of snapping. */}
						{active ? (
							<div
								aria-hidden="true"
								className="pointer-events-none absolute inset-0 overflow-visible transition-[clip-path] duration-300 ease-out motion-reduce:transition-none"
								style={{
									clipPath: `inset(${active.top}px 0px ${Math.max(height - active.bottom, 0)}px 0px)`,
								}}
							>
								<svg
									aria-hidden="true"
									className="overflow-visible"
									fill="none"
									height={height}
									width={width}
								>
									<path d={path} stroke="var(--primary)" strokeWidth={1} />
								</svg>
							</div>
						) : null}
					</>
				) : null}

				<ul ref={listRef} className="relative flex flex-col">
					{headings.map((heading) => (
						<li key={heading.id}>
							<a
								aria-current={heading.id === activeId ? "location" : undefined}
								className="block py-1.5 pr-2 transition-colors duration-200 hover:text-foreground data-[active=true]:font-medium data-[active=true]:text-[var(--primary)] data-[active=true]:hover:text-[var(--primary)] not-data-[active=true]:text-muted-foreground"
								data-active={heading.id === activeId}
								href={`#${heading.id}`}
								style={{ paddingInlineStart: itemOffset(heading.level) }}
							>
								{heading.text}
							</a>
						</li>
					))}
				</ul>
			</div>
		</nav>
	);
}
