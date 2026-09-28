import { tool } from "ai";
import { z } from "zod";
import { isValidFen, normalizeFen, fenSideToMove, fenPieceCount } from "./fen";

const TABLEBASE_BASE = "https://tablebase.lichess.ovh/standard";

const HEADERS = {
  accept: "application/json",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
};

// Position category -> category of the moves that preserve the optimal result.
const BEST_MOVE_CATEGORY: Record<string, string> = {
  win: "loss",
  loss: "win",
  draw: "draw",
  "cursed-win": "blessed-loss",
  "blessed-loss": "cursed-win",
};

export const getChessTablebaseTool = tool({
  description:
    "Solve a chess endgame exactly via the Lichess tablebase (7-piece Syzygy). Given a FEN with at most 7 pieces, returns the perfect-play outcome (win/loss/draw), distance-to-zeroing (dtz), distance-to-mate (dtm), and the best moves. Use for endgame questions like 'is this position winning and what's the fastest mate'.",
  inputSchema: z.object({
    fen: z
      .string()
      .describe("The FEN of the endgame position (max 7 pieces on the board)"),
  }),
  execute: async ({ fen }) => {
    const normalized = normalizeFen(fen);
    if (!normalized || !isValidFen(normalized)) {
      return { error: `Invalid FEN: "${fen}". Provide a valid FEN string.` };
    }
    const pieceCount = fenPieceCount(normalized);
    if (pieceCount > 7) {
      return {
        error: `Tablebase covers endgames with up to 7 pieces; this position has ${pieceCount}.`,
      };
    }

    try {
      const url = `${TABLEBASE_BASE}?fen=${encodeURIComponent(normalized)}`;
      const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(10000) });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        return {
          error: `Tablebase request failed: ${res.status} ${res.statusText}${text ? ` — ${text}` : ""}. The position may be illegal or unsupported.`,
        };
      }
      const data: any = await res.json();

      const allMoves = (data.moves ?? []).map((m: any) => ({
        uci: m.uci ?? "",
        san: m.san ?? "",
        dtz: m.dtz ?? null,
        dtm: m.dtm ?? null,
        category: m.category ?? "",
        zeroing: m.zeroing ?? false,
        checkmate: m.checkmate ?? false,
        stalemate: m.stalemate ?? false,
      }));

      const target = BEST_MOVE_CATEGORY[data.category ?? ""];
      const bestMoves = (target
        ? allMoves.filter((m: any) => m.category === target)
        : allMoves
      )
        .sort((a: any, b: any) => Math.abs(a.dtz ?? 1e9) - Math.abs(b.dtz ?? 1e9))
        .slice(0, 3);

      return {
        fen: normalized,
        sideToMove: fenSideToMove(normalized),
        category: data.category ?? null,
        checkmate: data.checkmate ?? false,
        stalemate: data.stalemate ?? false,
        insufficientMaterial: data.insufficient_material ?? false,
        dtz: data.dtz ?? null,
        dtm: data.dtm ?? null,
        bestMoves,
        moves: allMoves.slice(0, 60),
      };
    } catch (err) {
      return { error: `Failed to query tablebase: ${(err as Error).message}` };
    }
  },
});