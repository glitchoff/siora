import { tool } from "ai";
import { z } from "zod";
import { getBindings } from "#/lib/bindings";

const TMDB_BASE = "https://api.themoviedb.org/3";

export const movieTvSearchTool = tool({
  description: "Search for movies and TV shows by title, actor, or genre. Get ratings, cast, plot, and streaming info. Include the poster image in markdown answers.",
  inputSchema: z.object({
    query: z.string().describe("Search query for movie or TV show title"),
  }),
  execute: async ({ query }: { query: string }) => {
    const key = (await getBindings()).TMDB_API_KEY;
    if (!key) return { result: null, error: "TMDB API key not configured" };

    try {
      const searchRes = await fetch(
        `${TMDB_BASE}/search/multi?api_key=${key}&query=${encodeURIComponent(query)}&language=en-US&page=1&include_adult=false`,
        { headers: { accept: "application/json" } },
      );
      if (!searchRes.ok) return { result: null, error: `TMDB search failed: ${searchRes.status} ${searchRes.statusText}` };
      const searchData: any = await searchRes.json();

      const first = searchData.results?.find(
        (r: any) => r.media_type === "movie" || r.media_type === "tv",
      );
      if (!first) return { result: null };

      const [detailsRes, creditsRes] = await Promise.all([
        fetch(`${TMDB_BASE}/${first.media_type}/${first.id}?api_key=${key}&language=en-US`, {
          headers: { accept: "application/json" },
        }),
        fetch(`${TMDB_BASE}/${first.media_type}/${first.id}/credits?api_key=${key}&language=en-US`, {
          headers: { accept: "application/json" },
        }),
      ]);

      const [details, credits]: any[] = await Promise.all([
        detailsRes.json(),
        creditsRes.json(),
      ]);

      return {
        result: {
          id: details.id,
          title: details.title || details.name,
          type: first.media_type,
          overview: details.overview,
          rating: details.vote_average,
          year: (details.release_date || details.first_air_date || "").slice(0, 4),
          poster: details.poster_path
            ? `https://image.tmdb.org/t/p/w500${details.poster_path}`
            : null,
          cast: credits.cast?.slice(0, 5).map((p: any) => p.name) || [],
          director: credits.crew?.find((p: any) => p.job === "Director")?.name,
          genres: details.genres?.map((g: any) => g.name) || [],
        },
      };
    } catch {
      return { result: null, error: "TMDB search failed" };
    }
  },
});

export const trendingMoviesTool = tool({
  description: "Get currently trending movies.",
  inputSchema: z.object({}),
  execute: async () => {
    const key = (await getBindings()).TMDB_API_KEY;
    if (!key) return { results: [], error: "TMDB API key not configured" };

    try {
      const res = await fetch(`${TMDB_BASE}/trending/movie/week?api_key=${key}&language=en-US`, {
        headers: { accept: "application/json" },
      });
      const data: any = await res.json();
      return {
        results: data.results?.slice(0, 10).map((m: any) => ({
          id: m.id,
          title: m.title,
          rating: m.vote_average,
          year: (m.release_date || "").slice(0, 4),
          poster: m.poster_path ? `https://image.tmdb.org/t/p/w500${m.poster_path}` : null,
          overview: m.overview?.slice(0, 200),
        })) || [],
      };
    } catch {
      return { results: [], error: "Failed to fetch trending movies" };
    }
  },
});

export const trendingTvTool = tool({
  description: "Get currently trending TV shows.",
  inputSchema: z.object({}),
  execute: async () => {
    const key = (await getBindings()).TMDB_API_KEY;
    if (!key) return { results: [], error: "TMDB API key not configured" };

    try {
      const res = await fetch(`${TMDB_BASE}/trending/tv/week?api_key=${key}&language=en-US`, {
        headers: { accept: "application/json" },
      });
      const data: any = await res.json();
      return {
        results: data.results?.slice(0, 10).map((t: any) => ({
          id: t.id,
          name: t.name,
          rating: t.vote_average,
          year: (t.first_air_date || "").slice(0, 4),
          poster: t.poster_path ? `https://image.tmdb.org/t/p/w500${t.poster_path}` : null,
          overview: t.overview?.slice(0, 200),
        })) || [],
      };
    } catch {
      return { results: [], error: "Failed to fetch trending TV" };
    }
  },
});