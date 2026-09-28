import { tool } from "ai";
import { z } from "zod";
import { isValidFen, normalizeFen, fenSideToMove, uciToSan } from "./fen";

const CHESSDB_BASE = "https://www.chessdb.cn/cdb.php";
const LICHESS_CLOUD_EVAL = "https://lichess.org/api/cloud-eval";

const HEADERS = {
  accept: "application/json",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
};

/** ChessDB is CN-hosted and can hang from US/EU datacenters — bound every call. */
const FETCH_TIMEOUT_MS = 8000;

export type ScoredMove = {
  uci: string;
  san: string;
  score: number | null;
  winrate: number | null;
  rank: number | null;
  note: string;
};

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

/**
 * Fallback when ChessDB is down/unreachable/empty: Lichess cloud-eval.
 * Only covers positions seen in popular play, but it is globally served
 * and keeps the tools usable when ChessDB is not. (The masters opening
 * explorer at explorer.lichess.ovh now requires auth — cannot be used
 * as an unauthenticated fallback.)
 */
export async function queryLichessCloudEval(fen: string): Promise<ScoredMove[] | null> {
  try {
    const url = `${LICHESS_CLOUD_EVAL}?fen=${encodeURIComponent(fen)}&multiPv=5`;
    const res = await fetch(url, {
      headers: HEADERS,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const data: any = await res.json();
    const pvs = data?.pvs;
    if (!Array.isArray(pvs) || pvs.length === 0) return null;
    return pvs.map((pv: any, i: number) => {
      const line: string = pv.moves ?? "";
      const uci = line.split(" ")[0] ?? "";
      return {
        uci,
        san: uci ? uciToSan(fen, uci) : "",
        score: typeof pv.cp === "number" ? pv.cp : null,
        winrate: null,
        rank: i + 1,
        note: `depth ${data.depth ?? "?"}`,
      };
    });
  } catch {
    return null;
  }
}

export const analyzeChessPositionTool = tool({
  description:
    "Cloud-analysis a chess position via the ChessDB cloud book (Lichess cloud-eval fallback). Given a FEN, returns the candidate moves with evaluation scores (centipawns), rank, and win rate. Use for 'best move', 'why is this a blunder', or position evaluation questions.",
  inputSchema: z.object({
    fen: z
      .string()
      .describe(
        "A FEN string of the position to analyze, e.g. 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1'",
      ),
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
      console.warn("chessdb analyze failed, trying lichess fallback:", (err as Error).message);
    }
    if (!moves) {
      moves = await queryLichessCloudEval(normalized);
      source = "Lichess cloud-eval";
    }
    if (!moves || moves.length === 0) {
      return {
        fen: normalized,
        sideToMove: fenSideToMove(normalized),
        error: "No cloud analysis available for this position (ChessDB and Lichess both have no data).",
      };
    }

    moves.sort((a, b) => (b.score ?? -1e9) - (a.score ?? -1e9));

    return {
      source,
      fen: normalized,
      sideToMove: fenSideToMove(normalized),
      moves,
      summary:
        moves.length > 0
          ? {
              bestMove: moves[0].san,
              bestScore: moves[0].score,
              bestWinrate: moves[0].winrate,
            }
          : null,
    };
  },
});