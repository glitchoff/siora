const JIKAN_URL = "https://api.jikan.moe/v4";

// ─── Anime ──────────────────────────────────────────────────────────────────

export async function searchAnimeJikan(args: {
  query?: string;
  limit?: number;
  type?: string;
  status?: string;
  min_score?: number;
  max_score?: number;
  order_by?: string;
  sort?: string;
  genres?: string;
}) {
  try {
    const params = new URLSearchParams({
      limit: (args.limit ?? 10).toString(),
      order_by: args.order_by ?? "score",
      sort: args.sort ?? "desc",
    });
    if (args.query) params.set("q", args.query);
    if (args.type) params.set("type", args.type);
    if (args.status) params.set("status", args.status);
    if (args.min_score != null) params.set("min_score", args.min_score.toString());
    if (args.max_score != null) params.set("max_score", args.max_score.toString());
    if (args.genres) params.set("genres", args.genres);

    const res = await fetch(`${JIKAN_URL}/anime?${params}`);
    if (!res.ok) {
      const err: any = await res.json().catch(() => ({}));
      return { results: [], error: err.message || `HTTP ${res.status}` };
    }
    const data: any = await res.json();
    return {
      results: data.data?.map((a: any) => ({
        mal_id: a.mal_id,
        title: a.title,
        title_english: a.title_english,
        type: a.type,
        episodes: a.episodes,
        status: a.status,
        score: a.score,
        year: a.year ?? a.aired?.prop?.from?.year,
        genres: a.genres?.map((g: any) => g.name) || [],
        url: a.url,
        image: a.images?.jpg?.image_url,
      })) || [],
    };
  } catch (err: any) {
    return { results: [], error: err?.message || "Anime search failed" };
  }
}

export async function getAnimeDetailsJikan(mal_id: number) {
  try {
    const res = await fetch(`${JIKAN_URL}/anime/${mal_id}/full`);
    if (!res.ok) {
      const err: any = await res.json().catch(() => ({}));
      return { error: err.message || `HTTP ${res.status}` };
    }
    const data: any = await res.json();
    const a = data.data;
    if (!a) return { error: "Anime not found" };
    return {
      mal_id: a.mal_id,
      title: a.title,
      title_english: a.title_english,
      title_japanese: a.title_japanese,
      type: a.type,
      episodes: a.episodes,
      status: a.status,
      score: a.score,
      rank: a.rank,
      popularity: a.popularity,
      synopsis: a.synopsis,
      studios: a.studios?.map((s: any) => s.name) || [],
      genres: a.genres?.map((g: any) => g.name) || [],
      themes: a.themes?.map((t: any) => t.name) || [],
      url: a.url,
      image: a.images?.jpg?.image_url,
      trailer: a.trailer?.url,
    };
  } catch (err: any) {
    return { error: err?.message || "Failed to fetch anime details" };
  }
}

export async function getSeasonalAnimeJikan() {
  try {
    const res = await fetch(`${JIKAN_URL}/seasons/now?limit=15`);
    if (!res.ok) {
      const err: any = await res.json().catch(() => ({}));
      return { results: [], error: err.message || `HTTP ${res.status}` };
    }
    const data: any = await res.json();
    return {
      results: data.data?.map((a: any) => ({
        mal_id: a.mal_id,
        title: a.title,
        score: a.score,
        type: a.type,
        episodes: a.episodes,
        url: a.url,
        image: a.images?.jpg?.image_url,
      })) || [],
    };
  } catch (err: any) {
    return { results: [], error: err?.message || "Failed to fetch seasonal anime" };
  }
}

export async function getTopAnimeJikan(args: { type?: string; limit?: number }) {
  try {
    const params = new URLSearchParams({ limit: (args.limit ?? 10).toString() });
    if (args.type) params.set("type", args.type);
    const res = await fetch(`${JIKAN_URL}/top/anime?${params}`);
    if (!res.ok) {
      const err: any = await res.json().catch(() => ({}));
      return { results: [], error: err.message || `HTTP ${res.status}` };
    }
    const data: any = await res.json();
    return {
      results: data.data?.map((a: any) => ({
        mal_id: a.mal_id,
        rank: a.rank,
        title: a.title,
        score: a.score,
        type: a.type,
        url: a.url,
        image: a.images?.jpg?.image_url,
      })) || [],
    };
  } catch (err: any) {
    return { results: [], error: err?.message || "Failed to fetch top anime" };
  }
}

// ─── Manga ──────────────────────────────────────────────────────────────────

export async function searchMangaJikan(args: {
  query?: string;
  limit?: number;
  type?: string;
  status?: string;
  order_by?: string;
  sort?: string;
  genres?: string;
}) {
  try {
    const params = new URLSearchParams({
      limit: (args.limit ?? 10).toString(),
      order_by: args.order_by ?? "score",
      sort: args.sort ?? "desc",
    });
    if (args.query) params.set("q", args.query);
    if (args.type) params.set("type", args.type);
    if (args.status) params.set("status", args.status);
    if (args.genres) params.set("genres", args.genres);

    const res = await fetch(`${JIKAN_URL}/manga?${params}`);
    if (!res.ok) {
      const err: any = await res.json().catch(() => ({}));
      return { results: [], error: err.message || `HTTP ${res.status}` };
    }
    const data: any = await res.json();
    return {
      results: data.data?.map((m: any) => ({
        mal_id: m.mal_id,
        title: m.title,
        title_english: m.title_english,
        type: m.type,
        volumes: m.volumes,
        chapters: m.chapters,
        status: m.status,
        score: m.score,
        year: m.published?.prop?.from?.year,
        genres: m.genres?.map((g: any) => g.name) || [],
        authors: m.authors?.map((a: any) => a.name) || [],
        url: m.url,
        image: m.images?.jpg?.image_url,
      })) || [],
    };
  } catch (err: any) {
    return { results: [], error: err?.message || "Manga search failed" };
  }
}

export async function getMangaDetailsJikan(mal_id: number) {
  try {
    const res = await fetch(`${JIKAN_URL}/manga/${mal_id}/full`);
    if (!res.ok) {
      const err: any = await res.json().catch(() => ({}));
      return { error: err.message || `HTTP ${res.status}` };
    }
    const data: any = await res.json();
    const m = data.data;
    if (!m) return { error: "Manga not found" };
    return {
      mal_id: m.mal_id,
      title: m.title,
      title_english: m.title_english,
      title_japanese: m.title_japanese,
      type: m.type,
      volumes: m.volumes,
      chapters: m.chapters,
      status: m.status,
      score: m.score,
      rank: m.rank,
      popularity: m.popularity,
      synopsis: m.synopsis,
      authors: m.authors?.map((a: any) => a.name) || [],
      genres: m.genres?.map((g: any) => g.name) || [],
      themes: m.themes?.map((t: any) => t.name) || [],
      url: m.url,
      image: m.images?.jpg?.image_url,
    };
  } catch (err: any) {
    return { error: err?.message || "Failed to fetch manga details" };
  }
}

export async function getTopMangaJikan(args: { type?: string; limit?: number }) {
  try {
    const params = new URLSearchParams({ limit: (args.limit ?? 10).toString() });
    if (args.type) params.set("type", args.type);
    const res = await fetch(`${JIKAN_URL}/top/manga?${params}`);
    if (!res.ok) {
      const err: any = await res.json().catch(() => ({}));
      return { results: [], error: err.message || `HTTP ${res.status}` };
    }
    const data: any = await res.json();
    return {
      results: data.data?.map((m: any) => ({
        mal_id: m.mal_id,
        rank: m.rank,
        title: m.title,
        score: m.score,
        type: m.type,
        url: m.url,
        image: m.images?.jpg?.image_url,
      })) || [],
    };
  } catch (err: any) {
    return { results: [], error: err?.message || "Failed to fetch top manga" };
  }
}