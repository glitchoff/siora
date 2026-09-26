import { slugify } from "#/lib/headings";

/**
 * Assign stable `id`s to h2/h3 so an outline can link to them.
 *
 * Duplicate headings get a numeric suffix (`intro`, `intro-1`) in document
 * order — the same scheme `extractHeadings` uses when it builds the outline,
 * so the two always agree on the same anchor.
 *
 * Heading text is read from the rendered text nodes, so inline code, links and
 * emphasis contribute their plain text, not their markup.
 */
export function rehypeHeadingIds() {
	return (tree: any) => {
		const seen = new Map<string, number>();

		const visit = (node: any) => {
			if (!node || typeof node !== "object") return;

			if (
				node.type === "element" &&
				(node.tagName === "h2" || node.tagName === "h3") &&
				!node.properties?.id
			) {
				const text = textContent(node).trim();
				const base = slugify(text);

				if (base) {
					const count = seen.get(base) ?? 0;
					seen.set(base, count + 1);
					node.properties = node.properties ?? {};
					node.properties.id = count === 0 ? base : `${base}-${count}`;

					/* The site header is sticky (h-16). Without this, clicking an
					   outline link parks the heading underneath it. */
					const existing = node.properties.className;
					const classes = Array.isArray(existing)
						? existing
						: typeof existing === "string"
							? existing.split(/\s+/)
							: [];
					node.properties.className = [
						...classes.filter(Boolean),
						"scroll-mt-24",
					];
				}
			}

			const children = node.children;
			if (Array.isArray(children)) {
				for (const child of children) visit(child);
			}
		};

		visit(tree);
	};
}

function textContent(node: any): string {
	if (!node) return "";
	if (typeof node.value === "string") return node.value;
	if (Array.isArray(node.children)) {
		return node.children.map(textContent).join("");
	}
	return "";
}
