const ANILIST_URL = "https://graphql.anilist.co";

const SEARCH_ANIME = `
query ($search: String, $page: Int, $perPage: Int, $format: MediaFormat, $status: MediaStatus, $sort: [MediaSort], $genreIn: [String]) {
  Page(page: $page, perPage: $perPage) {
    media(search: $search, type: ANIME, format: $format, status: $status, sort: $sort, genre_in: $genreIn) {
      id idMal
      title { romaji english native }
      format episodes status averageScore genres
      coverImage { large }
      siteUrl
      startDate { year }
    }
  }
}`;

const DETAIL_ANIME = `
query ($id: Int) {
  Media(id: $id, type: ANIME) {
    id idMal
    title { romaji english native }
    format episodes status averageScore popularity
    description (asHtml: false)
    genres tags { name }
    coverImage { large }
    bannerImage
    siteUrl
    trailer { id site }
    studios { nodes { name } }
    startDate { year }
    season seasonYear duration
    rankings { rank type }
  }
}`;

const SEASONAL_ANIME = `
query ($season: MediaSeason, $seasonYear: Int, $page: Int, $perPage: Int) {
  Page(page: $page, perPage: $perPage) {
    media(season: $season, seasonYear: $seasonYear, type: ANIME, sort: POPULARITY_DESC) {
      id idMal
      title { romaji english }
      format episodes averageScore genres
      coverImage { large }
      siteUrl
    }
  }
}`;

const TOP_ANIME = `
query ($page: Int, $perPage: Int, $format: MediaFormat) {
  Page(page: $page, perPage: $perPage) {
    media(type: ANIME, sort: SCORE_DESC, format: $format) {
      id idMal
      title { romaji english }
      format episodes averageScore genres
      coverImage { large }
      siteUrl
      rankings { rank type }
    }
  }
}`;

// ─── Manga queries ─────────────────────────────────────────────────────────

const SEARCH_MANGA = `
query ($search: String, $page: Int, $perPage: Int, $format: MediaFormat, $status: MediaStatus, $sort: [MediaSort]) {
  Page(page: $page, perPage: $perPage) {
    media(search: $search, type: MANGA, format: $format, status: $status, sort: $sort) {
      id idMal
      title { romaji english native }
      format volumes chapters status averageScore genres
      coverImage { large }
      siteUrl
      startDate { year }
    }
  }
}`;

const DETAIL_MANGA = `
query ($idMal: Int) {
  Media(idMal: $idMal, type: MANGA) {
    id idMal
    title { romaji english native }
    format volumes chapters status averageScore popularity
    description (asHtml: false)
    genres tags { name }
    coverImage { large }
    siteUrl
    startDate { year }
    rankings { rank type }
  }
}`;

const TOP_MANGA = `
query ($page: Int, $perPage: Int) {
  Page(page: $page, perPage: $perPage) {
    media(type: MANGA, sort: SCORE_DESC) {
      id idMal
      title { romaji english }
      format averageScore volumes chapters
      coverImage { large }
      siteUrl
      rankings { rank type }
    }
  }
}`;

// ─── Helpers ────────────────────────────────────────────────────────────────

function getSeason(): { season: string; year: number } {
  const d = new Date();
  const m = d.getMonth() + 1;
  const season =
    m <= 3 ? "WINTER" : m <= 6 ? "SPRING" : m <= 9 ? "SUMMER" : "FALL";
  const year = d.getFullYear();
  // If month is Jan-Mar, AniList season might use previous year for winter
  return { season, year: season === "WINTER" && m <= 2 ? year : year };
}

const FORMAT_MAP: Record<string, string> = {
  TV: "TV",
  OVA: "OVA",
  Movie: "MOVIE",
  Special: "SPECIAL",
  ONA: "ONA",
  Music: "MUSIC",
};

const STATUS_MAP: Record<string, string> = {
  airing: "RELEASING",
  complete: "FINISHED",
  upcoming: "NOT_YET_RELEASED",
};

const SORT_MAP: Record<string, string[]> = {
  score: ["SCORE_DESC"],
  popularity: ["POPULARITY_DESC"],
  members: ["FAVOURITES_DESC"],
  title: ["TITLE_ROMAJI"],
  start_date: ["START_DATE_DESC"],
  episodes: ["EPISODES_DESC"],
  rank: ["SCORE_DESC"],
};

function stripHtml(s: string | null | undefined): string {
  if (!s) return "";
  return s.replace(/<[^>]*>/g, "").replace(/&#\d+;/g, "").trim();
}

async function query(
  gql: string,
  vars: Record<string, unknown>,
): Promise<any> {
  const res = await fetch(ANILIST_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query: gql, variables: vars }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`AniList HTTP ${res.status}: ${body.slice(0, 200)}`);
  }
  const json: any = await res.json();
  if (json.errors) {
    throw new Error(json.errors[0]?.message || "AniList API error");
  }
  return json.data;
}

// ─── Anime helpers ──────────────────────────────────────────────────────────

export async function searchAnimeAnilist(args: {
  query?: string;
  limit?: number;
  type?: string;
  status?: string;
  order_by?: string;
  sort?: string;
  genres?: string;
}) {
  try {
    const vars: Record<string, unknown> = {
      search: args.query,
      page: 1,
      perPage: args.limit ?? 10,
    };
    if (args.type && FORMAT_MAP[args.type]) vars.format = FORMAT_MAP[args.type];
    if (args.status && STATUS_MAP[args.status]) vars.status = STATUS_MAP[args.status];
    if (args.order_by && SORT_MAP[args.order_by]) vars.sort = SORT_MAP[args.order_by];
    const data = await query(SEARCH_ANIME, vars);
    const media = data?.Page?.media ?? [];
    return {
      results: media.map((a: any) => ({
        id: a.id,
        provider: "anilist" as const,
        title: a.title?.english || a.title?.romaji || "Unknown",
        score: a.averageScore ? a.averageScore / 10 : undefined,
        episodes: a.episodes,
        genres: a.genres || [],
        coverImage: a.coverImage?.large,
        type: a.format,
        status: a.status,
        year: a.startDate?.year,
        url: a.siteUrl,
      })),
    };
  } catch (err: any) {
    return { results: [], error: err?.message || "AniList search failed" };
  }
}

export async function getAnimeDetailsAnilist(id: number) {
  try {
    const data = await query(DETAIL_ANIME, { id });
    const a = data?.Media;
    if (!a) return { error: "Anime not found on AniList" };
    const topRank = a.rankings?.find((r: any) => r.type === "ranked");
    return {
      id: a.id,
      provider: "anilist" as const,
      title: a.title?.english || a.title?.romaji || "Unknown",
      score: a.averageScore ? a.averageScore / 10 : undefined,
      episodes: a.episodes,
      genres: a.genres || [],
      coverImage: a.coverImage?.large,
      synopsis: stripHtml(a.description),
      title_japanese: a.title?.native,
      type: a.format,
      status: a.status,
      rank: topRank?.rank,
      popularity: a.popularity,
      studios: a.studios?.nodes?.map((s: any) => s.name) || [],
      themes: a.tags?.map((t: any) => t.name) || [],
      url: a.siteUrl,
      trailer: a.trailer
        ? a.trailer.site === "youtube"
          ? `https://www.youtube.com/watch?v=${a.trailer.id}`
          : `https://www.bilibili.com/video/${a.trailer.id}`
        : undefined,
    };
  } catch (err: any) {
    return { error: err?.message || "Failed to fetch anime details from AniList" };
  }
}

export async function getSeasonalAnimeAnilist() {
  try {
    const { season, year } = getSeason();
    const data = await query(SEASONAL_ANIME, { season, seasonYear: year, page: 1, perPage: 15 });
    const media = data?.Page?.media ?? [];
    return {
      results: media.map((a: any) => ({
        id: a.id,
        provider: "anilist" as const,
        title: a.title?.english || a.title?.romaji || "Unknown",
        score: a.averageScore ? a.averageScore / 10 : undefined,
        episodes: a.episodes,
        genres: a.genres || [],
        coverImage: a.coverImage?.large,
        type: a.format,
        url: a.siteUrl,
      })),
    };
  } catch (err: any) {
    return { results: [], error: err?.message || "Failed to fetch seasonal anime from AniList" };
  }
}

export async function getTopAnimeAnilist(args: { type?: string; limit?: number }) {
  try {
    const vars: Record<string, unknown> = { page: 1, perPage: args.limit ?? 10 };
    if (args.type && FORMAT_MAP[args.type]) vars.format = FORMAT_MAP[args.type];
    const data = await query(TOP_ANIME, vars);
    const media = data?.Page?.media ?? [];
    return {
      results: media.map((a: any) => {
        const topRank = a.rankings?.find((r: any) => r.type === "ranked");
        return {
          id: a.id,
          provider: "anilist" as const,
          title: a.title?.english || a.title?.romaji || "Unknown",
          score: a.averageScore ? a.averageScore / 10 : undefined,
          episodes: a.episodes,
          genres: a.genres || [],
          coverImage: a.coverImage?.large,
          type: a.format,
          rank: topRank?.rank,
          url: a.siteUrl,
        };
      }),
    };
  } catch (err: any) {
    return { results: [], error: err?.message || "Failed to fetch top anime from AniList" };
  }
}

// ─── Manga helpers ──────────────────────────────────────────────────────────

export async function searchMangaAnilist(args: {
  query?: string;
  limit?: number;
  type?: string;
  status?: string;
  order_by?: string;
  sort?: string;
}) {
  try {
    const vars: Record<string, unknown> = {
      search: args.query,
      page: 1,
      perPage: args.limit ?? 10,
    };
    if (args.type) vars.format = args.type.toUpperCase();
    if (args.status && STATUS_MAP[args.status]) vars.status = STATUS_MAP[args.status];
    if (args.order_by && SORT_MAP[args.order_by]) vars.sort = SORT_MAP[args.order_by];
    const data = await query(SEARCH_MANGA, vars);
    const media = data?.Page?.media ?? [];
    return {
      results: media.map((m: any) => ({
        mal_id: m.idMal,
        title: m.title?.romaji || m.title?.english || "Unknown",
        title_english: m.title?.english,
        type: m.format,
        volumes: m.volumes,
        chapters: m.chapters,
        status: m.status,
        score: m.averageScore ? m.averageScore / 10 : undefined,
        year: m.startDate?.year,
        genres: m.genres || [],
        url: m.siteUrl,
        image: m.coverImage?.large,
      })),
    };
  } catch (err: any) {
    return { results: [], error: err?.message || "AniList manga search failed" };
  }
}

export async function getMangaDetailsAnilist(mal_id: number) {
  try {
    const data = await query(DETAIL_MANGA, { idMal: mal_id });
    const m = data?.Media;
    if (!m) return { error: "Manga not found on AniList" };
    const topRank = m.rankings?.find((r: any) => r.type === "ranked");
    return {
      mal_id: m.idMal,
      title: m.title?.romaji || m.title?.english || "Unknown",
      title_english: m.title?.english,
      title_japanese: m.title?.native,
      type: m.format,
      volumes: m.volumes,
      chapters: m.chapters,
      status: m.status,
      score: m.averageScore ? m.averageScore / 10 : undefined,
      rank: topRank?.rank,
      popularity: m.popularity,
      synopsis: stripHtml(m.description),
      authors: [],
      genres: m.genres || [],
      themes: m.tags?.map((t: any) => t.name) || [],
      url: m.siteUrl,
      image: m.coverImage?.large,
    };
  } catch (err: any) {
    return { error: err?.message || "Failed to fetch manga details from AniList" };
  }
}

export async function getTopMangaAnilist(args: { limit?: number }) {
  try {
    const data = await query(TOP_MANGA, { page: 1, perPage: args.limit ?? 10 });
    const media = data?.Page?.media ?? [];
    return {
      results: media.map((m: any) => {
        const topRank = m.rankings?.find((r: any) => r.type === "ranked");
        return {
          mal_id: m.idMal,
          rank: topRank?.rank,
          title: m.title?.romaji || m.title?.english || "Unknown",
          score: m.averageScore ? m.averageScore / 10 : undefined,
          type: m.format,
          volumes: m.volumes,
          chapters: m.chapters,
          url: m.siteUrl,
          image: m.coverImage?.large,
        };
      }),
    };
  } catch (err: any) {
    return { results: [], error: err?.message || "Failed to fetch top manga from AniList" };
  }
}