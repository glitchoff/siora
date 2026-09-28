import { tool } from "ai";
import { z } from "zod";

export type EspnGameBasic = {
  id: string;
  status: string;
  homeTeam: string;
  homeScore: string;
  awayTeam: string;
  awayScore: string;
};

export type EspnGameDetail = EspnGameBasic & {
  venue: string;
  broadcast: string;
  homeRecord: string;
  awayRecord: string;
  leaders: { category: string; leaders: { name: string; value: string }[] }[];
};

export type EspnArticle = {
  headline: string;
  description: string;
  published: string;
};

export type EspnTeam = {
  name: string;
  abbrev: string;
  record?: string;
};

export type EspnRanking = {
  rank: number;
  team: string;
  record?: string;
  points?: number;
};

const HEADERS = {
  accept: "application/json",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
};

function pickCompetitor(competition: any, homeAway: string) {
  const c = competition?.competitors?.find((c: any) => c.homeAway === homeAway);
  return {
    team: c?.team?.abbreviation ?? "",
    score: c?.score ?? "",
    record: c?.records?.[0]?.summary ?? "",
  };
}

export const sportsScoreboardTool = tool({
  description:
    "Get live and recent scores, schedules, and match-ups for a sport and league (NFL, NBA, MLB, NHL, soccer). Never use for cricket — use the cricbuzz tools instead. Empty results usually mean off-season; tell the user.",
  inputSchema: z.object({
    sport: z
      .string()
      .describe(
        "The sport name (e.g. 'football', 'basketball', 'baseball', 'hockey', 'soccer')",
      ),
    league: z
      .string()
      .describe(
        "The league abbreviation or sub-slug (e.g. 'nfl', 'college-football', 'nba', 'wnba', 'mlb', 'nhl', 'eng.1', 'usa.1')",
      ),
    dates: z
      .string()
      .optional()
      .describe("Optional date in YYYYMMDD format to query historical or future matches"),
    page: z.number().optional().default(1).describe("Page number"),
    pageSize: z.number().optional().default(10).describe("Results per page"),
  }),
  execute: async ({ sport, league, dates, page = 1, pageSize = 10 }) => {
    try {
      let url = `https://site.api.espn.com/apis/site/v2/sports/${sport}/${league}/scoreboard`;
      if (dates) url += `?dates=${dates}`;

      const res = await fetch(url, { headers: HEADERS });
      if (!res.ok) return { error: `Failed to fetch sports scoreboard: ${res.status} ${res.statusText}` };

      const data: any = await res.json();
      const allEvents: any[] = data.events || [];
      const events = allEvents.slice((page - 1) * pageSize, page * pageSize);

      return {
        games: events.map((e: any) => {
          const comp = e.competitions?.[0];
          const home = pickCompetitor(comp, "home");
          const away = pickCompetitor(comp, "away");
          return {
            id: e.id,
            status: comp?.status?.type?.description ?? e.status?.type?.description ?? "",
            homeTeam: home.team,
            homeScore: home.score,
            awayTeam: away.team,
            awayScore: away.score,
          } satisfies EspnGameBasic;
        }),
        total: allEvents.length,
        page,
        hasMore: page * pageSize < allEvents.length,
      };
    } catch (err: any) {
      return { error: err.message || "Failed to fetch scoreboard data" };
    }
  },
});

export const sportsNewsTool = tool({
  description: "Get recent sports articles and news headlines for a given sport and league.",
  inputSchema: z.object({
    sport: z.string().describe("The sport name (e.g. 'football', 'basketball', 'soccer')"),
    league: z.string().describe("The league abbreviation (e.g. 'nfl', 'nba', 'eng.1')"),
    page: z.number().optional().default(1).describe("Page number"),
    pageSize: z.number().optional().default(5).describe("Results per page"),
  }),
  execute: async ({ sport, league, page = 1, pageSize = 5 }) => {
    try {
      const url = `https://site.api.espn.com/apis/site/v2/sports/${sport}/${league}/news`;
      const res = await fetch(url, { headers: HEADERS });
      if (!res.ok) return { error: `Failed to fetch sports news: ${res.status} ${res.statusText}` };

      const data: any = await res.json();
      const allArticles: any[] = data.articles || [];
      const articles = allArticles.slice((page - 1) * pageSize, page * pageSize);

      return {
        articles: articles.map((a: any) => ({
          headline: a.headline ?? "",
          description: (a.description ?? "").substring(0, 300),
          published: a.published ?? "",
        } satisfies EspnArticle)),
        total: allArticles.length,
        page,
        hasMore: page * pageSize < allArticles.length,
      };
    } catch (err: any) {
      return { error: err.message || "Failed to fetch news data" };
    }
  },
});

export const sportsTeamsTool = tool({
  description: "Get a listing of teams for a given sport and league.",
  inputSchema: z.object({
    sport: z.string().describe("The sport name"),
    league: z.string().describe("The league slug"),
    team: z
      .string()
      .optional()
      .describe("Optional specific team abbreviation, slug, or ID"),
  }),
  execute: async ({ sport, league, team }) => {
    try {
      let url = `https://site.api.espn.com/apis/site/v2/sports/${sport}/${league}/teams`;
      if (team) url += `/${team}`;

      const res = await fetch(url, { headers: HEADERS });
      if (!res.ok) return { error: `Failed to fetch sports teams: ${res.status} ${res.statusText}` };

      const data: any = await res.json();

      if (team) {
        return {
          team: {
            name: data.team?.displayName ?? data.team?.name ?? "",
            abbrev: data.team?.abbreviation ?? "",
            record: data.team?.recordSummary ?? data.team?.record?.summary ?? "",
          } satisfies EspnTeam,
        };
      }

      const teams: any[] = data.sports?.[0]?.leagues?.[0]?.teams || [];
      return {
        teams: teams.map((t: any) => ({
          name: t.team?.displayName ?? t.team?.name ?? "",
          abbrev: t.team?.abbreviation ?? "",
          record: t.team?.recordSummary ?? "",
        } satisfies EspnTeam)),
      };
    } catch (err: any) {
      return { error: err.message || "Failed to fetch team data" };
    }
  },
});

export const sportsGameSummaryTool = tool({
  description:
    "Get a summary of a specific game — scores, team records, stat leaders, and scoring plays.",
  inputSchema: z.object({
    sport: z.string().describe("The sport name"),
    league: z.string().describe("The league slug"),
    gameId: z.string().describe("The identifier for the specific game event (e.g., '400934572')"),
  }),
  execute: async ({ sport, league, gameId }) => {
    try {
      const url = `https://site.api.espn.com/apis/site/v2/sports/${sport}/${league}/summary?event=${gameId}`;
      const res = await fetch(url, { headers: HEADERS });
      if (!res.ok) return { error: `Failed to fetch sports game summary: ${res.status} ${res.statusText}` };

      const data: any = await res.json();
      const comp = data.header?.competitions?.[0];
      const home = pickCompetitor(comp, "home");
      const away = pickCompetitor(comp, "away");

      return {
        id: gameId,
        status: comp?.status?.type?.description ?? "",
        homeTeam: home.team,
        homeScore: home.score,
        awayTeam: away.team,
        awayScore: away.score,
        homeRecord: home.record,
        awayRecord: away.record,
        venue: comp?.venue?.fullName ?? "",
        broadcast: comp?.broadcasts?.[0]?.names?.[0] ?? "",
        leaders: (data.leaders || []).map((l: any) => ({
          category: l.name,
          leaders: (l.leaders || []).slice(0, 2).map((ld: any) => ({
            name: ld.athlete?.displayName ?? "",
            value: ld.value?.toString() ?? "",
          })),
        })),
      } satisfies EspnGameDetail;
    } catch (err: any) {
      return { error: err.message || "Failed to fetch game summary" };
    }
  },
});

export const sportsRankingsTool = tool({
  description: "Get league standings or college poll rankings for a sport and league.",
  inputSchema: z.object({
    sport: z.string().describe("The sport name (e.g. 'football', 'basketball')"),
    league: z.string().describe("The league slug (e.g. 'college-football', 'mens-college-basketball')"),
    page: z.number().optional().default(1).describe("Page number"),
    pageSize: z.number().optional().default(15).describe("Results per page"),
  }),
  execute: async ({ sport, league, page = 1, pageSize = 15 }) => {
    try {
      const url = `https://site.api.espn.com/apis/site/v2/sports/${sport}/${league}/rankings`;
      const res = await fetch(url, { headers: HEADERS });
      if (!res.ok) return { error: `Failed to fetch sports rankings: ${res.status} ${res.statusText}` };

      const data: any = await res.json();
      const allRanks: any[] = data.rankings || [];
      const ranks = allRanks.slice((page - 1) * pageSize, page * pageSize);

      return {
        rankings: ranks.map((r: any) => ({
          rank: r.current ?? r.rank ?? 0,
          team: r.team?.displayName ?? r.school?.name ?? "",
          record: r.recordSummary ?? "",
          points: r.points ?? undefined,
        } satisfies EspnRanking)),
        total: allRanks.length,
        page,
        hasMore: page * pageSize < allRanks.length,
      };
    } catch (err: any) {
      return { error: err.message || "Failed to fetch rankings data" };
    }
  },
});