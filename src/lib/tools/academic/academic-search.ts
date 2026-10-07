import { tool } from "ai";
import { z } from "zod";
import { TinyFish } from "@tiny-fish/sdk";
import { getBindings } from "#/lib/bindings";

interface PaperResult {
  title: string;
  authors: string[];
  url: string;
  source: string;
  abstract?: string;
  year?: number;
  venue?: string;
  citedBy?: number;
  pdfUrl?: string;
}

let tinyFishClient: TinyFish | null = null;

async function getTinyFish(): Promise<TinyFish | null> {
  if (tinyFishClient) return tinyFishClient;
  const apiKey = (await getBindings()).TINYFISH_API_KEY;
  if (!apiKey) return null;
  tinyFishClient = new TinyFish({ apiKey });
  return tinyFishClient;
}

/** Primary: TinyFish research-paper search (authors, venue, year, citations, PDF links). */
async function searchResearchPapers(query: string, maxResults: number): Promise<PaperResult[] | null> {
  const tf = await getTinyFish();
  if (!tf) return null;
  try {
    const res = await tf.search.query({
      query,
      domain_type: "research_paper",
      purpose: `Find academic papers for the research query: ${query}`,
    });
    if (res.results.length === 0) return null;
    return res.results.slice(0, maxResults).map((r) => ({
      title: r.title || "",
      authors: r.authors ?? [],
      url: r.url,
      source: "TinyFish",
      abstract: r.snippet || undefined,
      year: r.year ?? (r.date ? parseInt(r.date.substring(0, 4)) || undefined : undefined),
      venue: r.venue ?? r.publisher ?? undefined,
      citedBy: r.cited_by_count,
      pdfUrl: r.pdf_url,
    }));
  } catch {
    return null;
  }
}

async function searchArxiv(query: string, maxResults: number): Promise<PaperResult[]> {
  try {
    const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(query)}&max_results=${maxResults}&sortBy=relevance`;
    const res = await fetch(url);
    const xml = await res.text();
    const entries = xml.split("<entry>").slice(1);
    return entries.slice(0, maxResults).map((entry) => {
      const title = entry.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1]?.trim() || "";
      const authors = [...entry.matchAll(/<author>[\s\S]*?<name>([\s\S]*?)<\/name>[\s\S]*?<\/author>/g)].map((m) => m[1].trim());
      const link = entry.match(/<id[^>]*>([\s\S]*?)<\/id>/)?.[1]?.trim() || "";
      const summary = entry.match(/<summary[^>]*>([\s\S]*?)<\/summary>/)?.[1]?.trim() || "";
      const yearMatch = entry.match(/<published[^>]*>(\d{4})/);
      return { title, authors, url: link, source: "arXiv", abstract: summary.substring(0, 500), year: yearMatch ? parseInt(yearMatch[1]) : undefined };
    });
  } catch { return []; }
}

interface S2Paper {
  title?: string;
  url?: string;
  abstract?: string | null;
  publicationDate?: string;
  authors?: { name?: string }[];
}

async function searchSemanticScholar(query: string, maxResults: number): Promise<PaperResult[]> {
  try {
    const url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(query)}&limit=${maxResults}&fields=title,authors,url,publicationDate,abstract`;
    const res = await fetch(url, { headers: { "User-Agent": "Siora/1.0" } });
    const data = (await res.json()) as { data?: S2Paper[] };
    return (data.data ?? []).map((p) => ({
      title: p.title || "",
      authors: (p.authors ?? []).map((a) => a.name ?? ""),
      url: p.url || "",
      source: "Semantic Scholar",
      abstract: p.abstract ? p.abstract.substring(0, 500) : undefined,
      year: p.publicationDate ? parseInt(p.publicationDate.substring(0, 4)) || undefined : undefined,
    }));
  } catch { return []; }
}

interface CrossrefWork {
  title?: string[];
  URL?: string;
  DOI?: string;
  author?: { given?: string; family?: string }[];
  published?: { "date-parts"?: number[][] };
}

async function searchCrossref(query: string, maxResults: number): Promise<PaperResult[]> {
  try {
    const url = `https://api.crossref.org/works?query=${encodeURIComponent(query)}&rows=${maxResults}`;
    const res = await fetch(url, { headers: { "User-Agent": "Siora/1.0" } });
    const data = (await res.json()) as { message?: { items?: CrossrefWork[] } };
    return (data.message?.items ?? []).map((p) => ({
      title: p.title?.[0] || "",
      authors: (p.author ?? []).map((a) => `${a.given || ""} ${a.family || ""}`.trim()),
      url: p.URL || p.DOI ? `https://doi.org/${p.DOI}` : "",
      source: "Crossref",
      year: p.published?.["date-parts"]?.[0]?.[0],
    }));
  } catch { return []; }
}

interface PubmedRecord {
  title?: string;
  source?: string;
  authors?: { name?: string }[];
  pubdate?: string;
}

async function searchPubmed(query: string, maxResults: number): Promise<PaperResult[]> {
  try {
    const searchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(query)}&retmax=${maxResults}&retmode=json`;
    const searchRes = await fetch(searchUrl);
    const searchData = (await searchRes.json()) as { esearchresult?: { idlist?: string[] } };
    const ids = searchData.esearchresult?.idlist ?? [];
    if (ids.length === 0) return [];

    const fetchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${ids.join(",")}&retmode=json`;
    const fetchRes = await fetch(fetchUrl);
    const fetchData = (await fetchRes.json()) as { result?: Record<string, PubmedRecord | undefined> };
    return ids.map((id) => {
      const r = fetchData.result?.[id];
      return {
        title: r?.title || "",
        authors: (r?.authors ?? []).map((a) => a.name ?? ""),
        url: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
        source: "PubMed",
        year: r?.pubdate ? parseInt(r.pubdate.substring(0, 4)) || undefined : undefined,
        abstract: r?.source || "",
      };
    });
  } catch { return []; }
}

export const academicSearchTool = tool({
  description:
    "Search academic papers via research-grade academic web search — returns titles, authors, abstracts, venue, year, citation counts, and PDF links for citation. " +
    "Falls back to arXiv, Semantic Scholar, Crossref, and PubMed when the research search is unavailable. Run this before answering any research query.",
  inputSchema: z.object({
    query: z.string().describe("Search query for academic papers"),
    source: z
      .enum(["all", "arxiv", "semantic_scholar", "crossref", "pubmed"])
      .optional()
      .default("all")
      .describe("Leave as 'all' for the research search. Pick a specific database only when domain-specific coverage is required (e.g. 'pubmed' for clinical/biology, 'arxiv' for CS/physics/math) — this bypasses the research search."),
    maxResults: z.number().optional().default(5).describe("Max results (1–10). Default 5. Use fewer for focused queries."),
  }),
  execute: async ({ query, source, maxResults }) => {
    const limit = Math.min(Math.max(1, maxResults), 10);

    // Explicit database request → go direct to that provider.
    if (source === "arxiv") {
      const results = await searchArxiv(query, limit);
      return { results, total: results.length, source };
    }
    if (source === "semantic_scholar") {
      const results = await searchSemanticScholar(query, limit);
      return { results, total: results.length, source };
    }
    if (source === "crossref") {
      const results = await searchCrossref(query, limit);
      return { results, total: results.length, source };
    }
    if (source === "pubmed") {
      const results = await searchPubmed(query, limit);
      return { results, total: results.length, source };
    }

    // Default: research-paper search, legacy database stack as fallback.
    const research = await searchResearchPapers(query, limit);
    if (research && research.length > 0) {
      return { results: research, total: research.length, source: "tinyfish" };
    }

    const results: PaperResult[] = [];
    const searches: Promise<PaperResult[]>[] = [
      searchArxiv(query, limit),
      searchSemanticScholar(query, limit),
      searchCrossref(query, limit),
      searchPubmed(query, limit),
    ];
    const settled = await Promise.allSettled(searches);
    for (const s of settled) {
      if (s.status === "fulfilled") results.push(...s.value);
    }

    return { results, total: results.length, source };
  },
});