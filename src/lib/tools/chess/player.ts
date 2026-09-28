import { tool } from "ai";
import { z } from "zod";

const HEADERS = {
  accept: "application/json",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
};

function isoDate(ts: number | null): string | null {
  return ts ? new Date(ts * 1000).toISOString().slice(0, 10) : null;
}

async function fetchChesscomPlayer(username: string) {
  const [profileRes, statsRes] = await Promise.all([
    fetch(`https://api.chess.com/pub/player/${encodeURIComponent(username)}`, {
      headers: HEADERS,
      signal: AbortSignal.timeout(10000),
    }),
    fetch(`https://api.chess.com/pub/player/${encodeURIComponent(username)}/stats`, {
      headers: HEADERS,
      signal: AbortSignal.timeout(10000),
    }),
  ]);
  if (!profileRes.ok) {
    return {
      error: `Chess.com profile request failed: ${profileRes.status} ${profileRes.statusText}. Check the username.`,
    };
  }
  const profile: any = await profileRes.json();
  const stats: any = statsRes.ok ? await statsRes.json() : {};

  const timeControl = (key: string) => {
    const c = stats[key];
    if (!c) return null;
    return {
      rating: c.last?.rating ?? null,
      games: (c.record?.win ?? 0) + (c.record?.loss ?? 0) + (c.record?.draw ?? 0),
      best: c.best?.rating ?? null,
    };
  };

  return {
    platform: "chesscom",
    username: profile.username ?? username,
    title: profile.title ?? null,
    name: profile.name ?? null,
    country: profile.country?.slice(-2).toUpperCase() ?? null,
    joined: isoDate(profile.joined ?? null),
    url: profile.url ?? null,
    online: profile.last_online
      ? Date.now() / 1000 - profile.last_online < 600
      : null,
    followers: profile.followers ?? null,
    isStreamer: profile.is_streamer ?? false,
    ratings: [
      { key: "bullet", label: "Bullet", ...timeControl("chess_bullet") },
      { key: "blitz", label: "Blitz", ...timeControl("chess_blitz") },
      { key: "rapid", label: "Rapid", ...timeControl("chess_rapid") },
      { key: "classical", label: "Classical", ...timeControl("chess_daily") },
      {
        key: "puzzle",
        label: "Puzzle",
        rating: stats.tactics?.highest?.rating ?? null,
        games: null,
        best: stats.tactics?.highest?.rating ?? null,
      },
    ].filter((r: any) => r.rating != null),
  };
}

async function fetchLichessPlayer(username: string) {
  const res = await fetch(`https://lichess.org/api/user/${encodeURIComponent(username)}`, {
    headers: HEADERS,
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    return {
      error: `Lichess profile request failed: ${res.status} ${res.statusText}. Check the username.`,
    };
  }
  const u: any = await res.json();
  const perf = (key: string) => {
    const p = u.perfs?.[key];
    if (!p || p.rating == null) return null;
    return { rating: p.rating, games: p.games ?? null, best: p.rating ?? null };
  };

  return {
    platform: "lichess",
    username: u.username ?? username,
    title: u.title ?? null,
    name: u.profile?.realName ?? null,
    country: (u.profile?.country ?? null)?.toUpperCase() ?? null,
    joined: isoDate(u.createdAt ? u.createdAt / 1000 : null),
    url: u.url ?? null,
    online: u.online ?? null,
    followers: null,
    isStreamer: false,
    playTime: u.playTime?.total ?? null,
    ratings: [
      { key: "bullet", label: "Bullet", ...perf("bullet") },
      { key: "blitz", label: "Blitz", ...perf("blitz") },
      { key: "rapid", label: "Rapid", ...perf("rapid") },
      { key: "classical", label: "Classical", ...perf("classical") },
      { key: "puzzle", label: "Puzzle", ...perf("puzzle") },
    ].filter((r: any) => r.rating != null),
  };
}

export const getChessPlayerTool = tool({
  description:
    "Get a chess player's public profile and ratings from Chess.com or Lichess. Returns title, name, country, joined date, current ratings per time control (bullet/blitz/rapid/classical/puzzle). Use for 'analyze my profile' or 'which time control am I strongest in'.",
  inputSchema: z.object({
    platform: z
      .enum(["chesscom", "lichess"])
      .describe("Which platform the username belongs to: 'chesscom' or 'lichess'."),
    username: z.string().describe("The player's username on that platform"),
  }),
  execute: async ({ platform, username }) => {
    try {
      const result =
        platform === "lichess"
          ? await fetchLichessPlayer(username)
          : await fetchChesscomPlayer(username);
      if (result.error) return result;
      return { player: result };
    } catch (err) {
      return { error: `Failed to fetch player: ${(err as Error).message}` };
    }
  },
});