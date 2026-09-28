import { tool } from "ai";
import { z } from "zod";

export const grepSearchTool = tool({
  description: "Search real-world code examples and docs across millions of public GitHub repositories. Returns matched snippets with source file URLs — always link them in answers.",
  inputSchema: z.object({
    query: z.string().describe("Search query (e.g. function name, error message, code pattern)"),
    language: z.string().optional().describe("Filter by programming language (e.g. typescript, python, rust)"),
    page: z.number().optional().describe("Page number (30 results per page)"),
  }),
  execute: async ({ query, language, page }) => {
    const url = `https://grep.app/api/search?q=${encodeURIComponent(query)}${language ? `&lang=${language}` : ""}${page ? `&page=${page}` : ""}`;
    const res = await fetch(url);
    const data: any = await res.json();
    return {
      total: data.hits?.total ?? 0,
      results: (data.hits?.hits || []).map((h: any) => ({
        repo: h.repo,
        path: h.path,
        branch: h.branch,
        snippet: (h.content?.snippet ?? "").substring(0, 500),
        matches: h.total_matches,
      })),
    };
  },
});