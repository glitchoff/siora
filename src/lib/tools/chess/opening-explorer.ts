import { tool } from "ai";
import { z } from "zod";
import { isValidFen, normalizeFen, fenSideToMove } from "./fen";
import { queryLichessCloudEval, type ScoredMove } from "./chessdb";

const CHESSDB_BASE = "https://www.chessdb.cn/cdb.php";

const HEADERS = {
  accept: "application/json",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
};

/** ChessDB is CN-hosted and can hang from US/EU datacenters — bound every call. */
const FETCH_TIMEOUT_MS = 8000;

async function queryChessDb(fen: string): Promise<ScoredMove[] | null> {
  const url = `${CHESSDB_BASE}?action=queryall&board=${encodeURIComponent(fen)}&json=1`;
  const res = await fetch(url, {
    headers: HEADERS,
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) return null;
  const data: any = await res.json();
  if (data.status !== "ok" || !Array.isArray(data.moves) || data.moves.length === 0) {
    return null;
  }
  return data.moves.map((m: any) => ({
    uci: m.uci ?? "",
    san: m.san ?? "",
    score: typeof m.score === "number" ? m.score : null,
    winrate: typeof m.winrate === "string" ? parseFloat(m.winrate) : null,
    rank: m.rank ?? null,
    note: m.note ?? "",
  }));
}

export const exploreChessOpeningTool = tool({
  description:
    "Explore opening theory for a position via the ChessDB cloud book, backed by millions of master/human games. Given a FEN, returns the most-played candidate moves ranked by win rate with engine scores (falls back to Lichess cloud-eval engine lines when ChessDB has no data). Use for 'what do people play here', 'is my move common', or opening popularity questions.",
  inputSchema: z.object({
    fen: z.string().describe("The FEN of the position to explore"),
  }),
  execute: async ({ fen }) => {
    const normalized = normalizeFen(fen);
    if (!normalized || !isValidFen(normalized)) {
      return { error: `Invalid FEN: "${fen}". Provide a valid FEN string.` };
    }

    let moves: ScoredMove[] | null = null;
    let source = "ChessDB cloud book";
    try {
      moves = await queryChessDb(normalized);
    } catch (err) {
      moves = null;
      console.warn("chessdb opening failed, trying lichess fallback:", (err as Error).message);
    }
    if (!moves) {
      // The Lichess masters explorer now requires auth — cloud-eval engine
      // lines are the only unauthenticated fallback available.
      moves = await queryLichessCloudEval(normalized);
      source = "Lichess cloud-eval (engine lines, not game popularity)";
    }
    if (!moves || moves.length === 0) {
      return {
        fen: normalized,
        sideToMove: fenSideToMove(normalized),
        error: "No opening data for this position (ChessDB and Lichess cloud-eval both empty).",
      };
    }

    // ChessDB ranks by win rate; cloud-eval lines have no win rate — rank
    // those by engine score instead.
    if (moves.some((m) => m.winrate != null)) {
      moves.sort((a, b) => (b.winrate ?? -1) - (a.winrate ?? -1));
    } else {
      moves.sort((a, b) => (b.score ?? -1e9) - (a.score ?? -1e9));
    }

    return {
      source,
      fen: normalized,
      sideToMove: fenSideToMove(normalized),
      moves,
      summary:
        moves.length > 0
          ? { mostPopular: moves[0].san, winrate: moves[0].winrate }
          : null,
    };
  },
});