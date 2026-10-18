import { tool } from "ai";
import { z } from "zod";

const HEADERS = {
  accept: "application/json",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
};

const NDJSON_HEADERS = {
  ...HEADERS,
  accept: "application/x-ndjson",
};

function extractResult(pgn: string | undefined): string {
  const m = /\[Result\s+"([^"]+)"\]/.exec(pgn ?? "");
  return m ? m[1] : "*";
}

function normalizeChesscomGame(g: any): any {
  const white = g.white ?? {};
  const black = g.black ?? {};
  const result = extractResult(g.pgn);
  return {
    platform: "chesscom",
    id: g.uuid ?? null,
    url: g.url ?? null,
    rated: g.rated ?? false,
    timeControl: g.time_control ?? "",
    timeClass: g.time_class ?? "",
    endTime: g.end_time ?? null,
    eco: g.eco ?? null,
    opening: g.opening?.name ?? null,
    result,
    white: { name: white.username ?? "", rating: white.rating ?? null, result: white.result ?? null },
    black: { name: black.username ?? "", rating: black.rating ?? null, result: black.result ?? null },
    pgn: g.pgn ?? "",
  };
}

function normalizeLichessGame(g: any): any {
  const white = g.players?.white ?? {};
  const black = g.players?.black ?? {};
  const winner = white.winner ? "white" : black.winner ? "black" : null;
  return {
    platform: "lichess",
    id: g.id ?? null,
    url: `https://lichess.org/${g.id ?? ""}`,
    rated: g.rated ?? false,
    timeControl: g.clock ? `${g.clock.initial}+${g.clock.increment}` : g.speed ?? "",
    timeClass: g.speed ?? "",
    endTime: Math.round((g.lastMoveAt ?? 0) / 1000),
    eco: g.opening?.eco ?? null,
    opening: g.opening?.name ?? null,
    result: winner ? (winner === "white" ? "1-0" : "0-1") : "1/2-1/2",
    white: {
      name: white.user?.name ?? white.name ?? "",
      rating: white.rating ?? null,
      result: white.winner ? "win" : black.winner ? "loss" : "draw",
    },
    black: {
      name: black.user?.name ?? black.name ?? "",
      rating: black.rating ?? null,
      result: black.winner ? "win" : white.winner ? "loss" : "draw",
    },
    pgn: g.pgn ?? "",
  };
}

export async function fetchChesscomGames(username: string, limit: number) {
  const archivesRes = await fetch(
    `https://api.chess.com/pub/player/${encodeURIComponent(username)}/games/archives`,
    { headers: HEADERS, signal: AbortSignal.timeout(10000) },
  );
  if (!archivesRes.ok) {
    return {
      error: `Chess.com archives request failed: ${archivesRes.status} ${archivesRes.statusText}. Check the username.`,
    };
  }
  const archives: string[] = ((await archivesRes.json()) as any).archives ?? [];
  const games: any[] = [];
  for (const url of [...archives].reverse()) {
    const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(10000) });
    if (!res.ok) continue;
    const data: any = await res.json();
    for (const g of (data.games ?? []).reverse()) games.push(g);
    if (games.length >= limit) break;
  }
  return { games: games.slice(0, limit).map(normalizeChesscomGame) };
}

export async function fetchLichessGames(username: string, limit: number) {
  const url = `https://lichess.org/api/games/user/${encodeURIComponent(username)}?max=${limit}&opening=true&clocks=false`;
  const res = await fetch(url, { headers: NDJSON_HEADERS, signal: AbortSignal.timeout(10000) });
  if (!res.ok) {
    return {
      error: `Lichess games request failed: ${res.status} ${res.statusText}. Check the username.`,
    };
  }
  const text = await res.text();
  const games = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      try {
        return normalizeLichessGame(JSON.parse(line));
      } catch {
        return null;
      }
    })
    .filter((g): g is any => g !== null);
  return { games };
}

export const getChessGamesTool = tool({
  description:
    "Fetch a player's recent chess games as PGN from Chess.com or Lichess. Returns the last N games with players, ratings, time control, result, opening name, and full PGN. Use to analyze a user's real games ('analyze my last game') — the PGN can then be fed to position analysis.",
  inputSchema: z.object({
    platform: z
      .enum(["chesscom", "lichess"])
      .describe("Which platform the username belongs to: 'chesscom' or 'lichess'."),
    username: z.string().describe("The player's username on that platform"),
    limit: z
      .number()
      .optional()
      .default(10)
      .describe("How many recent games to fetch (max 50)"),
    since: z
      .number()
      .optional()
      .describe("Only return games that ended at/after this unix timestamp (seconds). Filters deterministically on endTime."),
  }),
  execute: async ({ platform, username, limit = 10, since }) => {
    const safeLimit = Math.min(Math.max(1, limit), 50);
    try {
      const result =
        platform === "lichess"
          ? await fetchLichessGames(username, safeLimit)
          : await fetchChesscomGames(username, safeLimit);
      if (result.error) return result;
      const games = since
        ? (result.games ?? []).filter((g: any) => (g.endTime ?? 0) >= since)
        : (result.games ?? []);
      return { platform, username, games };
    } catch (err) {
      return { error: `Failed to fetch games: ${(err as Error).message}` };
    }
  },
});