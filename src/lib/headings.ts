export type Heading = {
	id: string;
	text: string;
	level: number;
};

export type OutlineItem = Heading;

const FENCE_RE = /^(```|~~~)/;

/**
 * Turn heading text into a URL fragment. Mirrors the common GitHub-style
 * rules closely enough for prose headings: lowercase, spaces to hyphens,
 * anything that isn't alphanumeric/hyphen/underscore dropped.
 */
export function slugify(text: string): string {
	return text
		.trim()
		.toLowerCase()
		.replace(/[^\p{L}\p{N}\s_-]/gu, "")
		.replace(/\s+/g, "-")
		.replace(/-+/g, "-")
		.replace(/^-|-$/g, "");
}

/** Strip the inline markdown noise a heading's raw source may carry. */
function plainText(raw: string): string {
	return raw
		.replace(/`([^`]*)`/g, "$1")
		.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
		.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
		.replace(/(\*\*|__|\*|_|~~)/g, "")
		.replace(/\s+/g, " ")
		.trim();
}

/**
 * Extract ATX headings from markdown source, assigning each a unique id in
 * document order. Fenced code blocks are skipped so `# comment` lines inside
 * a shell snippet never become outline entries.
 *
 * Ids must match what the renderer puts on the element, so both this and the
 * rehype plugin below go through `slugify` with the same duplicate counter.
 */
export function extractHeadings(markdown: string, maxLevel = 3): Heading[] {
	const lines = markdown.split(/\r?\n/);
	const seen = new Map<string, number>();
	const out: Heading[] = [];

	let inFence = false;
	let fenceMarker = "";

	for (const line of lines) {
		const fence = line.match(FENCE_RE);
		if (fence) {
			if (!inFence) {
				inFence = true;
				fenceMarker = fence[1];
			} else if (fence[1] === fenceMarker) {
				inFence = false;
				fenceMarker = "";
			}
			continue;
		}
		if (inFence) continue;

		const match = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
		if (!match) continue;

		const level = match[1].length;
		if (level > maxLevel) continue;

		const text = plainText(match[2]);
		if (!text) continue;

		const base = slugify(text);
		if (!base) continue;

		const count = seen.get(base) ?? 0;
		seen.set(base, count + 1);
		const id = count === 0 ? base : `${base}-${count}`;

		out.push({ id, text, level });
	}

	return out;
}
