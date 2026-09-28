const KITSU_URL = "https://kitsu.io/api/edge";

const SUBTYPE_MAP: Record<string, string> = {
  TV: "TV",
  OVA: "OVA",
  Movie: "movie",
  Special: "special",
  ONA: "ONA",
  Music: "music",
};

const STATUS_MAP: Record<string, string> = {
  airing: "current",
  complete: "finished",
  upcoming: "upcoming",
};

function getSeason(): { season: string; year: number } {
  const d = new Date();
  const m = d.getMonth() + 1;
  const season =
    m <= 3 ? "winter" : m <= 6 ? "spring" : m <= 9 ? "summer" : "fall";
  return { season, year: d.getFullYear() };
}

async function fetchKitsu(path: string): Promise<any> {
  const res = await fetch(`${KITSU_URL}${path}`, {
    headers: {
      Accept: "application/vnd.api+json",
      "Content-Type": "application/vnd.api+json",
    },
  });
  if (!res.ok) {
    throw new Error(`Kitsu API error: HTTP ${res.status}`);
  }
  return res.json();
}

function parseGenres(item: any, included: any[]): string[] {
  if (!included || !item.relationships?.categories?.data) return [];
  const categoryIds = new Set(
    item.relationships.categories.data.map((c: any) => c.id)
  );
  return included
    .filter((inc: any) => inc.type === "categories" && categoryIds.has(inc.id))
    .map((inc: any) => inc.attributes?.title)
    .filter(Boolean);
}

function mapAnimeItem(item: any, included: any[] = []) {
  const attrs = item.attributes || {};
  const genres = parseGenres(item, included);
  return {
    id: parseInt(item.id, 10),
    provider: "kitsu" as const,
    title: attrs.canonicalTitle || attrs.titles?.en || attrs.titles?.en_jp || "Unknown",
    score: attrs.averageRating ? parseFloat(attrs.averageRating) / 10 : undefined,
    episodes: attrs.episodeCount,
    genres,
    coverImage: attrs.posterImage?.large || attrs.posterImage?.medium || attrs.posterImage?.small,
    type: attrs.subtype,
    status: attrs.status,
    year: attrs.startDate ? new Date(attrs.startDate).getFullYear() : undefined,
    url: `https://kitsu.io/anime/${attrs.slug || item.id}`,
  };
}

export async function searchAnimeKitsu(args: {
  query?: string;
  limit?: number;
  type?: string;
  status?: string;
}) {
  try {
    const params = new URLSearchParams({
      "page[limit]": (args.limit ?? 10).toString(),
      include: "categories",
    });
    if (args.query) params.set("filter[text]", args.query);
    if (args.type && SUBTYPE_MAP[args.type]) {
      params.set("filter[subtype]", SUBTYPE_MAP[args.type]);
    }
    if (args.status && STATUS_MAP[args.status]) {
      params.set("filter[status]", STATUS_MAP[args.status]);
    }

    const data = await fetchKitsu(`/anime?${params.toString()}`);
    const items = data.data || [];
    return {
      results: items.map((item: any) => mapAnimeItem(item, data.included || [])),
    };
  } catch (err: any) {
    return { results: [], error: err.message || "Kitsu search failed" };
  }
}

export async function getAnimeDetailsKitsu(id: number) {
  try {
    const data = await fetchKitsu(`/anime/${id}?include=categories`);
    const item = data.data;
    if (!item) return { error: "Anime not found on Kitsu" };
    const attrs = item.attributes || {};
    const genres = parseGenres(item, data.included || []);

    return {
      id: parseInt(item.id, 10),
      provider: "kitsu" as const,
      title: attrs.canonicalTitle || attrs.titles?.en || attrs.titles?.en_jp || "Unknown",
      score: attrs.averageRating ? parseFloat(attrs.averageRating) / 10 : undefined,
      episodes: attrs.episodeCount,
      genres,
      coverImage: attrs.posterImage?.large || attrs.posterImage?.medium,
      synopsis: attrs.description || attrs.synopsis,
      title_japanese: attrs.titles?.ja_jp,
      type: attrs.subtype,
      status: attrs.status,
      rank: attrs.ratingRank,
      popularity: attrs.popularityRank,
      studios: [],
      themes: [],
      url: `https://kitsu.io/anime/${attrs.slug || item.id}`,
      trailer: attrs.youtubeVideoId ? `https://www.youtube.com/watch?v=${attrs.youtubeVideoId}` : undefined,
    };
  } catch (err: any) {
    return { error: err.message || "Failed to fetch anime details from Kitsu" };
  }
}

export async function getSeasonalAnimeKitsu() {
  try {
    const { season, year } = getSeason();
    const params = new URLSearchParams({
      "filter[season]": season,
      "filter[seasonYear]": year.toString(),
      sort: "-userCount",
      "page[limit]": "15",
      include: "categories",
    });

    const data = await fetchKitsu(`/anime?${params.toString()}`);
    const items = data.data || [];
    return {
      results: items.map((item: any) => mapAnimeItem(item, data.included || [])),
    };
  } catch (err: any) {
    return { results: [], error: err.message || "Failed to fetch seasonal anime from Kitsu" };
  }
}

export async function getTopAnimeKitsu(args: { type?: string; limit?: number }) {
  try {
    const params = new URLSearchParams({
      sort: "-averageRating",
      "page[limit]": (args.limit ?? 10).toString(),
      include: "categories",
    });
    if (args.type && SUBTYPE_MAP[args.type]) {
      params.set("filter[subtype]", SUBTYPE_MAP[args.type]);
    }

    const data = await fetchKitsu(`/anime?${params.toString()}`);
    const items = data.data || [];
    return {
      results: items.map((item: any) => {
        const mapped = mapAnimeItem(item, data.included || []);
        return {
          ...mapped,
          rank: item.attributes?.ratingRank,
        };
      }),
    };
  } catch (err: any) {
    return { results: [], error: err.message || "Failed to fetch top anime from Kitsu" };
  }
}