/**
 * Tiny FEN helpers — no chess engine dependency.
 * Used by the chess tools to validate model-provided FENs and convert
 * UCI puzzle solutions to (approximate) SAN.
 */

const FEN_RE =
  /^([prnbqkPRNBQK1-8]+\/){7}[prnbqkPRNBQK1-8]+ [wb] (-|[KQkq]{1,4}) (-|[a-h][36]) \d+ \d+$/;

/** Returns true if the FEN string is well-formed (placement, side, castling, ep, counters). */
export function isValidFen(fen: string): boolean {
  if (typeof fen !== "string" || !FEN_RE.test(fen.trim())) return false;
  const placement = fen.trim().split(" ")[0];
  for (const rank of placement.split("/")) {
    let sum = 0;
    for (const ch of rank) {
      sum += /\d/.test(ch) ? parseInt(ch, 10) : 1;
    }
    if (sum !== 8) return false;
  }
  return true;
}

/**
 * Best-effort repair of model-generated FENs. LLMs constantly emit FENs with
 * missing castling/ep/counters fields, wrong ep squares, or extra spaces —
 * strict validation then makes the chess tools look broken. Instead of
 * rejecting, fill in sane defaults and let the upstream service judge the
 * position itself. Returns null only when the board placement itself is
 * unrecoverable.
 */
export function normalizeFen(fen: string): string | null {
  if (typeof fen !== "string") return null;
  const cleaned = fen.trim().replace(/\s+/g, " ");
  const fields = cleaned.split(" ");
  if (fields.length === 0 || !fields[0]) return null;

  const placement = fields[0];
  const ranks = placement.split("/");
  if (ranks.length !== 8) return null;
  for (const rank of ranks) {
    if (!/^[prnbqkPRNBQK1-8]+$/.test(rank)) return null;
    let sum = 0;
    for (const ch of rank) {
      sum += /\d/.test(ch) ? parseInt(ch, 10) : 1;
    }
    if (sum !== 8) return null;
  }

  const side = fields[1] === "b" ? "b" : "w";
  const castlingRaw = fields[2];
  const castlingChars = typeof castlingRaw === "string" ? castlingRaw.replace(/[^KQkqA-Ha-h]/g, "") : "";
  const castling = castlingChars.length > 0 ? [...new Set(castlingChars.split(""))].join("") : "-";
  const epRaw = fields[3];
  const ep = typeof epRaw === "string" && /^[a-h][36]$/.test(epRaw) ? epRaw : "-";
  const halfmove = /^\d+$/.test(fields[4] ?? "") ? fields[4] : "0";
  const fullmove = /^\d+$/.test(fields[5] ?? "") ? fields[5] : "1";

  return `${placement} ${side} ${castling} ${ep} ${halfmove} ${fullmove}`;
}

/** The side to move ('w' | 'b') from a FEN, or null when malformed. */
export function fenSideToMove(fen: string): "w" | "b" | null {
  const parts = fen.trim().split(" ");
  return parts[1] === "w" || parts[1] === "b" ? (parts[1] as "w" | "b") : null;
}

/** Count pieces (kings included) from a FEN placement. */
export function fenPieceCount(fen: string): number {
  const placement = fen.trim().split(" ")[0] ?? "";
  let count = 0;
  for (const ch of placement) {
    if (/[prnbqkPRNBQK]/.test(ch)) count += 1;
  }
  return count;
}

type Board = string[][]; // [rank0..7] (rank8..rank1), each row file a..h

function parseBoard(fen: string): Board {
  const placement = fen.trim().split(" ")[0];
  return placement.split("/").map((rank) => {
    const row: string[] = [];
    for (const ch of rank) {
      if (/\d/.test(ch)) row.push(...Array(parseInt(ch, 10)).fill(""));
      else row.push(ch);
    }
    return row;
  });
}

function squareToBoardCoords(square: string): [number, number] {
  const file = square.charCodeAt(0) - 97; // a=0
  const rank = parseInt(square[1], 10); // 1..8
  return [8 - rank, file];
}

const PIECE_LETTERS: Record<string, string> = {
  p: "",
  n: "N",
  b: "B",
  r: "R",
  q: "Q",
  k: "K",
};

/**
 * Convert a UCI move (e.g. "e2e4", "e7e8q") to approximate SAN.
 * No disambiguation or check/mate detection — good enough for puzzle
 * solutions the agent displays to the user.
 */
export function uciToSan(fen: string, uci: string): string {
  const board = parseBoard(fen);
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const promotion = uci[4] ?? "";
  const [fr, fc] = squareToBoardCoords(from);
  const [tr, tc] = squareToBoardCoords(to);
  const piece = board[fr]?.[fc];
  if (!piece) return uci;

  const isCapture = Boolean(board[tr]?.[tc]);
  const letter = PIECE_LETTERS[piece.toLowerCase()] ?? "";
  const suffix = promotion ? `=${promotion.toUpperCase()}` : "";

  if (!letter) {
    // Pawn
    if (fc !== tc) return `${from[0]}x${to}${suffix}`;
    return `${to}${suffix}`;
  }
  if (isCapture) return `${letter}x${to}${suffix}`;
  return `${letter}${to}${suffix}`;
}