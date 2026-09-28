import { tool } from "ai";
import { z } from "zod";
import { uciToSan } from "./fen";

const HEADERS = {
  accept: "application/json",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
};

function solutionToSan(fen: string, solution: string[]): string[] {
  return (solution ?? []).map((uci) => uciToSan(fen, uci));
}

function extractResult(pgn: string | undefined): string {
  const m = /\[Result\s+"([^"]+)"\]/.exec(pgn ?? "");
  return m ? m[1] : "*";
}

function normalizePuzzle(raw: any): any {
  const game = raw.game ?? {};
  const puzzle = raw.puzzle ?? {};
  const white = game.players?.white;
  const black = game.players?.black;
  const winner = white?.winner ? "white" : black?.winner ? "black" : null;
  return {
    id: puzzle.id ?? "",
    rating: puzzle.rating ?? null,
    ratingDeviation: puzzle.ratingDeviation ?? null,
    plays: puzzle.plays ?? null,
    themes: puzzle.themes ?? [],
    fen: puzzle.fen ?? "",
    lastMove: puzzle.lastMove ?? null,
    initialPly: puzzle.initialPly ?? null,
    solutionUci: puzzle.solution ?? [],
    solutionSan: solutionToSan(puzzle.fen ?? "", puzzle.solution ?? []),
    game: {
      id: game.id ?? "",
      speed: game.clock ?? game.speed ?? null,
      white: { name: white?.name ?? white?.user?.name ?? "", rating: white?.rating ?? null },
      black: { name: black?.name ?? black?.user?.name ?? "", rating: black?.rating ?? null },
      winner,
      result: extractResult(game.pgn),
    },
  };
}

export const getChessPuzzleTool = tool({
  description:
    "Get a chess tactic puzzle from Lichess: the daily puzzle, or a specific puzzle by ID. Returns the position (FEN), rating, themes, and the solution in both UCI and SAN notation. Use for training, tactics practice, or showing the user a puzzle to solve.",
  inputSchema: z.object({
    id: z
      .string()
      .optional()
      .describe(
        "Optional Lichess puzzle ID (e.g. 'FwTuM'). Omit to fetch the daily puzzle.",
      ),
  }),
  execute: async ({ id }) => {
    try {
      const url = id
        ? `https://lichess.org/api/puzzle/${encodeURIComponent(id)}`
        : "https://lichess.org/api/puzzle/daily";
      const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(10000) });
      if (!res.ok) {
        return {
          error: `Lichess puzzle request failed: ${res.status} ${res.statusText}${
            id ? `. Puzzle "${id}" may not exist.` : ""
          }`,
        };
      }
      const data: any = await res.json();
      return { puzzle: normalizePuzzle(data) };
    } catch (err) {
      return { error: `Failed to fetch chess puzzle: ${(err as Error).message}` };
    }
  },
});