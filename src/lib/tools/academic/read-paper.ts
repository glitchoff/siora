import { tool } from "ai";
import { z } from "zod";

interface PaperData {
  title: string;
  authors: string[];
  abstract: string;
  url: string;
  source: string;
  year?: number;
  doi?: string;
}

// ── arXiv ─────────────────────────────────────────────────────────────────────

async function fetchArxiv(id: string): Promise<PaperData | null> {
  try {
    const res = await fetch(`https://export.arxiv.org/api/query?id_list=${id}&max_results=1`);
    const xml = await res.text();
    const entry = xml.split("<entry>")[1];
    if (!entry) return null;
    const title = entry.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1]?.trim().replace(/\s+/g, " ") || "";
    const authors = [...entry.matchAll(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>[\s\S]*?<\/author>/g)].map(m => m[1].trim());
    const summary = entry.match(/<summary[^>]*>([\s\S]*?)<\/summary>/)?.[1]?.trim().replace(/\s+/g, " ") || "";
    const yearMatch = entry.match(/<published[^>]*>(\d{4})/);
    const doiMatch = entry.match(/<arxiv:doi[^>]*>([\s\S]*?)<\/arxiv:doi>/);
    return {
      title,
      authors,
      abstract: summary,
      url: `https://arxiv.org/abs/${id}`,
      source: "arXiv",
      year: yearMatch ? parseInt(yearMatch[1]) : undefined,
      doi: doiMatch?.[1]?.trim(),
    };
  } catch {
    return null;
  }
}

// ── Semantic Scholar ──────────────────────────────────────────────────────────

async function fetchSemanticScholar(id: string): Promise<PaperData | null> {
  try {
    const url = `https://api.semanticscholar.org/graph/v1/paper/${id}?fields=title,authors,abstract,url,publicationDate,externalIds`;
    const res = await fetch(url, { headers: { "User-Agent": "Siora/1.0" } });
    if (!res.ok) return null;
    const data: any = await res.json();
    return {
      title: data.title || "",
      authors: (data.authors || []).map((a: any) => a.name),
      abstract: data.abstract || "",
      url: data.url || "",
      source: "Semantic Scholar",
      year: data.publicationDate ? parseInt(data.publicationDate.substring(0, 4)) : undefined,
      doi: data.externalIds?.DOI,
    };
  } catch {
    return null;
  }
}

// ── PubMed ────────────────────────────────────────────────────────────────────

async function fetchPubmed(pmid: string): Promise<PaperData | null> {
  try {
    // Fire both requests in parallel — summary for metadata, efetch for abstract text
    const summaryUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${pmid}&retmode=json`;
    const abstractUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pubmed&id=${pmid}&rettype=abstract&retmode=text`;

    const [summaryRes, abstractRes] = await Promise.all([
      fetch(summaryUrl, { headers: { "User-Agent": "Siora/1.0" } }),
      fetch(abstractUrl, { headers: { "User-Agent": "Siora/1.0" } }),
    ]);

    const summaryData: any = await summaryRes.json();
    const r = summaryData.result?.[pmid];
    if (!r) return null;

    const abstractText = abstractRes.ok ? await abstractRes.text() : "";
    const abstractMatch = abstractText.match(/Abstract\n+([\s\S]+?)(?:\n\n|\nAuthor information|\nCOPYRIGHT|$)/i);
    const abstract = abstractMatch
      ? abstractMatch[1].replace(/\s+/g, " ").trim()
      : abstractText.replace(/\s+/g, " ").trim().substring(0, 2000);

    const doi = (r.articleids || []).find((x: any) => x.idtype === "doi")?.value;

    return {
      title: r.title || "",
      authors: (r.authors || []).map((a: any) => a.name),
      abstract,
      url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
      source: "PubMed",
      year: r.pubdate ? parseInt(r.pubdate.substring(0, 4)) : undefined,
      doi,
    };
  } catch {
    return null;
  }
}

// ── Crossref ──────────────────────────────────────────────────────────────────

async function fetchCrossref(doi: string): Promise<PaperData | null> {
  try {
    const url = `https://api.crossref.org/works/${encodeURIComponent(doi)}`;
    const res = await fetch(url, { headers: { "User-Agent": "Siora/1.0" } });
    if (!res.ok) return null;
    const data: any = await res.json();
    const p = data.message;
    if (!p) return null;

    const abstract = p.abstract
      ? p.abstract.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim() // strip JATS XML tags
      : "";

    const authors = (p.author || []).map((a: any) =>
      [a.given, a.family].filter(Boolean).join(" ")
    );

    return {
      title: p.title?.[0] || "",
      authors,
      abstract,
      url: p.URL || `https://doi.org/${doi}`,
      source: "Crossref",
      year: p.published?.["date-parts"]?.[0]?.[0],
      doi,
    };
  } catch {
    return null;
  }
}

// ── ID extractors ─────────────────────────────────────────────────────────────

function extractArxivId(input: string): string | null {
  const m = input.match(/(?:arxiv\.org\/(?:abs|pdf)\/)?(\d{4}\.\d{4,5})(?:v\d+)?/i);
  return m ? m[1] : null;
}

function extractDoi(input: string): string | null {
  // Match bare DOIs or doi.org URLs
  const m = input.match(/(?:doi\.org\/)?(10\.\d{4,}\/[-._;()\/:a-zA-Z0-9]+)/i);
  return m ? m[1] : null;
}

function extractPubmedId(input: string): string | null {
  // pubmed.ncbi.nlm.nih.gov/12345678 or bare numeric ID ≥6 digits (heuristic)
  const urlMatch = input.match(/pubmed\.ncbi\.nlm\.nih\.gov\/(\d+)/i);
  if (urlMatch) return urlMatch[1];
  // bare PMID passed explicitly (all digits, 5-9 chars)
  if (/^\d{5,9}$/.test(input.trim())) return input.trim();
  return null;
}

// ── Abstract pagination ───────────────────────────────────────────────────────

function splitText(text: string, pageSize = 1500): string[] {
  const pages: string[] = [];
  for (let i = 0; i < text.length; i += pageSize) {
    pages.push(text.slice(i, i + pageSize));
  }
  return pages.length > 0 ? pages : ["(No abstract available)"];
}

// TODO: semantic_read_paper — paid tool for full-text section-by-section reading.
// Architecture: get_paper_index (returns TOC + abstract) → read_paper_section (fetches a named section).
// Use Semantic Scholar's /paper/{id}/citations + S2ORC for structured full text on supported papers.
// Gate behind a user tier check before exposing the tool.

// ── Tool ──────────────────────────────────────────────────────────────────────

export const readPaperAbstractTool = tool({
  description:
    "Fetch metadata and abstract for 1–3 academic papers in parallel. Supports arXiv IDs, DOIs, PubMed IDs, Semantic Scholar IDs, and paper URLs. Always prefer this over retrieve for academic papers. For full section-by-section reading of arXiv papers use read_arxiv_paper instead.",
  inputSchema: z.object({
    paperIds: z
      .array(z.string())
      .min(1)
      .max(3)
      .describe(
        "Array of 1–3 paper identifiers. Each can be an arXiv ID (e.g. 2301.12345), DOI (e.g. 10.1038/s41586-021-03819-2), PubMed ID (e.g. 34561994), Semantic Scholar paper ID, or a full paper URL from arxiv.org, pubmed.ncbi.nlm.nih.gov, doi.org, or semanticscholar.org"
      ),
    page: z
      .number()
      .optional()
      .default(0)
      .describe("Abstract page for all papers (0-indexed, 1500 chars each). Increment if any result has hasMore: true."),
  }),
  execute: async ({ paperIds, page = 0 }) => {
    const resolvePaper = async (paperId: string): Promise<{
      found: boolean;
      paperId: string;
      error?: string;
      page?: number;
      totalPages?: number;
      title?: string;
      authors?: string[];
      year?: number;
      url?: string;
      source?: string;
      doi?: string | null;
      abstract?: string;
      hasMore?: boolean;
      remainingPages?: number;
    }> => {
      const arxivId = extractArxivId(paperId);
      const doi = extractDoi(paperId);
      const pmid = extractPubmedId(paperId);

      let paper: PaperData | null = null;

      if (arxivId) {
        paper = await fetchArxiv(arxivId);
      }
      if (!paper && pmid) {
        paper = await fetchPubmed(pmid);
      }
      if (!paper && doi) {
        const [crossref, s2] = await Promise.all([
          fetchCrossref(doi),
          fetchSemanticScholar(`DOI:${doi}`),
        ]);
        if (crossref) {
          paper = crossref;
          if (!paper.abstract && s2?.abstract) paper.abstract = s2.abstract;
        } else {
          paper = s2;
        }
      }
      if (!paper) {
        const s2Match = paperId.match(/semanticscholar\.org\/paper\/[^/]+-([a-f0-9]+)/i);
        if (s2Match) paper = await fetchSemanticScholar(s2Match[1]);
      }
      if (!paper) {
        paper = await fetchSemanticScholar(encodeURIComponent(paperId));
      }

      if (!paper) {
        return { found: false, paperId, error: `Paper not found for: ${paperId}` };
      }

      const pages = splitText(paper.abstract);
      const totalPages = pages.length;
      const pageIndex = Math.min(Math.max(0, page), totalPages - 1);

      return {
        found: true,
        paperId,
        page: pageIndex,
        totalPages,
        title: paper.title,
        authors: paper.authors,
        year: paper.year,
        url: paper.url,
        source: paper.source,
        doi: paper.doi ?? null,
        abstract: pages[pageIndex],
        ...(pageIndex < totalPages - 1 ? { hasMore: true, remainingPages: totalPages - pageIndex - 1 } : {}),
      };
    };

    const results = await Promise.all(paperIds.map(resolvePaper));
    return { results };
  },
});