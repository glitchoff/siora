import { tool } from "ai";
import { z } from "zod";
import {
  searchAnimeAnilist,
  getAnimeDetailsAnilist,
  getSeasonalAnimeAnilist,
  getTopAnimeAnilist,
} from "./anilist";
import {
  searchAnimeKitsu,
  getAnimeDetailsKitsu,
  getSeasonalAnimeKitsu,
  getTopAnimeKitsu,
} from "./kitsu";

async function executeWithProvider<T extends { error?: string; results?: any[] }>(
  provider: "anilist" | "kitsu" | undefined,
  anilistFn: () => Promise<T>,
  kitsuFn: () => Promise<T>
): Promise<T> {
  if (provider === "anilist") {
    return anilistFn();
  }
  if (provider === "kitsu") {
    return kitsuFn();
  }
  try {
    const res = await anilistFn();
    if (!res.error && res.results && res.results.length > 0) {
      return res;
    }
  } catch {}
  try {
    return await kitsuFn();
  } catch (err: any) {
    return { results: [], error: err.message } as unknown as T;
  }
}

// ─── Search anime ───────────────────────────────────────────────────────────

export const searchAnimeTool = tool({
  description: "Search for anime by title or filters. Returns score, episodes, genres, and cover image. Place the cover image immediately after the title in answers.",
  inputSchema: z.object({
    query: z.string().optional().describe("Anime title search query"),
    limit: z.number().min(1).max(25).optional().default(10),
    type: z.enum(["TV", "OVA", "Movie", "Special", "ONA", "Music"]).optional().describe("Filter by anime type"),
    status: z.enum(["airing", "complete", "upcoming"]).optional().describe("Filter by airing status"),
    min_score: z.number().min(0).max(10).optional().describe("Minimum score filter"),
    max_score: z.number().min(0).max(10).optional().describe("Maximum score filter"),
    order_by: z.enum(["score", "rank", "popularity", "members", "title", "start_date", "episodes"]).optional().default("score"),
    sort: z.enum(["desc", "asc"]).optional().default("desc"),
    genres: z.string().optional().describe("Comma-separated genre name to filter by (e.g. Action, Comedy)"),
    provider: z.enum(["anilist", "kitsu"]).optional().describe("Specify provider to search on ('anilist' or 'kitsu'). Defaults to trying 'anilist' first with 'kitsu' fallback."),
  }),
  execute: async ({ provider, ...args }) =>
    executeWithProvider(
      provider,
      () => searchAnimeAnilist(args),
      () => searchAnimeKitsu(args)
    ),
});

// ─── Anime details ──────────────────────────────────────────────────────────

export const getAnimeDetailsTool = tool({
  description: "Get full details about a specific anime by its ID and provider.",
  inputSchema: z.object({
    id: z.number().min(1).describe("The unique ID of the anime"),
    provider: z.enum(["anilist", "kitsu"]).describe("The provider associated with this ID (from search results)"),
  }),
  execute: async ({ id, provider }) => {
    if (provider === "kitsu") {
      return getAnimeDetailsKitsu(id);
    }
    return getAnimeDetailsAnilist(id);
  },
});

// ─── Seasonal anime ─────────────────────────────────────────────────────────

export const getSeasonalAnimeTool = tool({
  description: "Get anime currently airing this season.",
  inputSchema: z.object({
    provider: z.enum(["anilist", "kitsu"]).optional().describe("Specify provider to get seasonal anime from. Defaults to trying 'anilist' first with 'kitsu' fallback."),
  }),
  execute: async ({ provider }) =>
    executeWithProvider(
      provider,
      () => getSeasonalAnimeAnilist(),
      () => getSeasonalAnimeKitsu()
    ),
});

// ─── Top anime ──────────────────────────────────────────────────────────────

export const getTopAnimeTool = tool({
  description: "Get top-ranked anime.",
  inputSchema: z.object({
    type: z.enum(["tv", "movie", "ova", "special", "ona", "music"]).optional(),
    limit: z.number().min(1).max(25).optional().default(10),
    provider: z.enum(["anilist", "kitsu"]).optional().describe("Specify provider to get top anime from. Defaults to trying 'anilist' first with 'kitsu' fallback."),
  }),
  execute: async ({ provider, ...args }) =>
    executeWithProvider(
      provider,
      () => getTopAnimeAnilist(args),
      () => getTopAnimeKitsu(args)
    ),
});