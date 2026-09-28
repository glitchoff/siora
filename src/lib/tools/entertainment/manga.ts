import { tool } from "ai";
import { z } from "zod";
import { searchMangaJikan, getMangaDetailsJikan, getTopMangaJikan } from "./jikan";
import { searchMangaAnilist, getMangaDetailsAnilist, getTopMangaAnilist } from "./anilist";

/**
 * Provider priority order.
 * Tools try each provider in this array until one succeeds.
 * Add new providers here and in `providerFns` below.
 */
export const MANGA_PROVIDERS = ["jikan", "anilist"] as const;
export type MangaProvider = (typeof MANGA_PROVIDERS)[number];

/**
 * Registry of all manga providers.
 * Key = provider name (matches MANGA_PROVIDERS), value = its API functions.
 * To add a new provider: write helpers in a new file, import them, add entry here.
 */
const providerFns: Record<string, {
  search: (args: any) => Promise<any>;
  details: (mal_id: number) => Promise<any>;
  top: (args: any) => Promise<any>;
}> = {
  jikan: {
    search: (args) => searchMangaJikan(args),
    details: (mal_id) => getMangaDetailsJikan(mal_id),
    top: (args) => getTopMangaJikan(args),
  },
  anilist: {
    search: (args) => searchMangaAnilist(args),
    details: (mal_id) => getMangaDetailsAnilist(mal_id),
    top: (args) => getTopMangaAnilist(args),
  },
};

/**
 * Try each provider (in MANGA_PROVIDERS order) until one returns data without error.
 * `fnName` matches the keys in `providerFns[provider]` (search, details, top).
 */
async function tryChain<T extends { error?: string }>(
  label: string,
  fnName: keyof typeof providerFns["jikan"],
  args: any,
): Promise<T> {
  for (const name of MANGA_PROVIDERS) {
    const fn = providerFns[name]?.[fnName];
    if (!fn) continue;
    try {
      const r = await fn(args);
      if (!r.error) return r as T;
    } catch {}
  }
  return { results: [], error: `${label}: All providers failed` } as unknown as T;
}

// ─── Search manga ───────────────────────────────────────────────────────────

export const searchMangaTool = tool({
  description: "Search for manga by title or filters. Returns score, volumes, chapters, genres, and cover image. Place the cover image immediately after the title in answers.",
  inputSchema: z.object({
    query: z.string().optional().describe("Manga title search query"),
    limit: z.number().min(1).max(25).optional().default(10),
    type: z.enum(["Manga", "Novel", "Manhwa", "Manhua", "Doujinshi", "One-shot"]).optional().describe("Filter by manga type"),
    status: z.enum(["publishing", "complete", "upcoming", "hiatus", "discontinued"]).optional().describe("Filter by publication status"),
    order_by: z.enum(["score", "rank", "popularity", "members", "title", "start_date", "chapters"]).optional().default("score"),
    sort: z.enum(["desc", "asc"]).optional().default("desc"),
    genres: z.string().optional().describe("Comma-separated genre IDs to filter by"),
  }),
  execute: async (args) => tryChain("Manga Search", "search", args),
});

// ─── Manga details ──────────────────────────────────────────────────────────

export const getMangaDetailsTool = tool({
  description: "Get full details about a specific manga by its MyAnimeList ID.",
  inputSchema: z.object({
    mal_id: z.number().min(1).describe("MyAnimeList ID of the manga"),
  }),
  execute: async ({ mal_id }) => tryChain("Manga Details", "details", { mal_id }),
});

// ─── Top manga ──────────────────────────────────────────────────────────────

export const getTopMangaTool = tool({
  description: "Get top-ranked manga from MyAnimeList.",
  inputSchema: z.object({
    type: z.enum(["manga", "novel", "manhwa", "manhua", "doujinshi", "oneshot"]).optional(),
    limit: z.number().min(1).max(25).optional().default(10),
  }),
  execute: async (args) => tryChain("Top Manga", "top", args),
});