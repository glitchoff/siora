import { tool } from "ai";
import { z } from "zod";

// arXiv papers have an HTML rendering at ar5iv.org which is produced from the
// LaTeX source — it has proper section headings we can parse without a browser.
// Fallback: arxiv.org/html/{id} (arXiv's own HTML renderer, newer).
const AR5IV_BASE = "https://ar5iv.org/html";
const ARXIV_HTML_BASE = "https://arxiv.org/html";

// ── Helpers ───────────────────────────────────────────────────────────────────

function extractArxivId(input: string): string | null {
  const m = input.match(/(?:arxiv\.org\/(?:abs|pdf|html)\/)?(\d{4}\.\d{4,5})(?:v\d+)?/i);
  return m ? m[1] : null;
}

/** Strip all HTML tags and collapse whitespace. */
function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

interface Section {
  /** Heading text, e.g. "Introduction", "2 Methods" */
  heading: string;
  /** Normalised slug used for matching, e.g. "introduction", "methods" */
  slug: string;
  /** Raw inner HTML of the section */
  content: string;
}

/**
 * Parse <section> or <div class="ltx_section"> blocks from arXiv HTML.
 * Returns all sections with their headings.
 */
function parseSections(html: string): Section[] {
  const sections: Section[] = [];

  // ar5iv wraps sections in <section class="ltx_section"> or <section class="ltx_appendix">
  // arxiv HTML uses similar structure. We split on opening section tags.
  const sectionRe = /<(section|div)[^>]*class="[^"]*ltx_(section|subsection|appendix|chapter)[^"]*"[^>]*>/gi;
  const headingRe = /<h\d[^>]*class="[^"]*ltx_title[^"]*"[^>]*>([\s\S]*?)<\/h\d>/i;

  let match: RegExpExecArray | null;
  const positions: number[] = [];
  const tags: string[] = [];

  // Collect all section start positions
  const re = new RegExp(sectionRe.source, "gi");
  while ((match = re.exec(html)) !== null) {
    positions.push(match.index);
    tags.push(match[0]);
  }

  for (let i = 0; i < positions.length; i++) {
    const start = positions[i];
    const end = positions[i + 1] ?? html.length;
    const chunk = html.slice(start, end);

    const hMatch = headingRe.exec(chunk);
    if (!hMatch) continue;

    const heading = stripHtml(hMatch[1]).trim();
    if (!heading) continue;

    // Remove the heading element itself from content to avoid duplication
    const content = chunk.replace(hMatch[0], "");

    sections.push({
      heading,
      slug: heading.toLowerCase().replace(/^\d+[\s.]+/, "").trim(),
      content,
    });
  }

  return sections;
}

/**
 * Find the best matching section for a query string.
 * Tries exact slug match first, then substring match.
 */
function findSection(sections: Section[], query: string): Section | null {
  const q = query.toLowerCase().trim();
  // Exact slug
  let found = sections.find(s => s.slug === q);
  if (found) return found;
  // Starts with
  found = sections.find(s => s.slug.startsWith(q) || q.startsWith(s.slug));
  if (found) return found;
  // Contains
  found = sections.find(s => s.slug.includes(q) || q.includes(s.slug));
  return found ?? null;
}

/** Race ar5iv and arxiv.org/html — return whichever responds first with valid content. */
async function fetchArxivHtml(arxivId: string): Promise<string | null> {
  const tryFetch = async (url: string): Promise<string | null> => {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": "Siora/1.0" },
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) return null;
      const text = await res.text();
      return text.includes("ltx_section") || text.includes("ltx_title") ? text : null;
    } catch {
      return null;
    }
  };

  // Race both sources — first valid response wins
  return new Promise((resolve) => {
    let settled = 0;
    const done = (result: string | null) => {
      if (result) { resolve(result); return; }
      if (++settled === 2) resolve(null);
    };
    tryFetch(`${AR5IV_BASE}/${arxivId}`).then(done);
    tryFetch(`${ARXIV_HTML_BASE}/${arxivId}`).then(done);
  });
}

// ── Tool ──────────────────────────────────────────────────────────────────────

export const readArxivPaperTool = tool({
  description:
    "Read an arXiv paper's full text by section. On first call (no section param) returns the list of available sections + the abstract so you know what to request. Then call again with a section name to get its content. Avoids redundant calls — one tool handles both discovery and reading.",
  inputSchema: z.object({
    arxivId: z
      .string()
      .describe("arXiv paper ID (e.g. 2301.12345) or full arxiv.org URL"),
    section: z
      .string()
      .optional()
      .describe(
        "Section name to fetch, e.g. 'Introduction', 'Methods', 'Results', 'Conclusion'. Omit to get the section index + abstract first."
      ),
    page: z
      .number()
      .optional()
      .default(0)
      .describe("Page within the section (0-indexed, 2000 chars each). Increment if hasMore is true."),
  }),
  execute: async ({ arxivId: rawId, section, page = 0 }) => {
    const arxivId = extractArxivId(rawId);
    if (!arxivId) {
      return { found: false, error: `Invalid arXiv ID: ${rawId}` };
    }

    const html = await fetchArxivHtml(arxivId);
    if (!html) {
      return {
        found: false,
        error: `Could not fetch HTML for arXiv:${arxivId}. The paper may not have an HTML version yet. Use read_paper to get the abstract instead.`,
      };
    }

    const sections = parseSections(html);
    const sectionNames = sections.map(s => s.heading);

    // No section requested → return index + abstract
    if (!section) {
      // Pull abstract from the HTML (it's usually in a <div class="ltx_abstract">)
      const abstractMatch = html.match(/<div[^>]*class="[^"]*ltx_abstract[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
      const abstract = abstractMatch ? stripHtml(abstractMatch[1]).replace(/^abstract\s*/i, "").trim() : "";

      return {
        found: true,
        arxivId,
        url: `https://arxiv.org/abs/${arxivId}`,
        abstract: abstract || "(Abstract not found in HTML — use read_paper)",
        sections: sectionNames,
        hint: "Call read_arxiv_paper again with a section name from the sections list to read its content.",
      };
    }

    // Section requested → find and return it paginated
    const matched = findSection(sections, section);
    if (!matched) {
      return {
        found: false,
        error: `Section "${section}" not found. Available sections: ${sectionNames.join(", ")}`,
        sections: sectionNames,
      };
    }

    const text = stripHtml(matched.content);
    const PAGE_SIZE = 2000;
    const pages: string[] = [];
    for (let i = 0; i < text.length; i += PAGE_SIZE) pages.push(text.slice(i, i + PAGE_SIZE));
    if (pages.length === 0) pages.push("(Section appears to be empty)");

    const pageIndex = Math.min(Math.max(0, page), pages.length - 1);

    return {
      found: true,
      arxivId,
      section: matched.heading,
      page: pageIndex,
      totalPages: pages.length,
      content: pages[pageIndex],
      ...(pageIndex < pages.length - 1
        ? { hasMore: true, remainingPages: pages.length - pageIndex - 1 }
        : {}),
    };
  },
});