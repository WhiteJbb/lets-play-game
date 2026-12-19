import type { Chess, Color } from "chess.js";

/** Sound sufficient proof, not a heuristic evaluation. No search of move trees.
 * Fixed pawn walls: no pawn can move/capture and neither king can make the
 * first pawn capture even with the opposing king removed. Pawn attack squares
 * and occupancy then never change, so neither side can ever deliver check.
 * Unknown/more complex positions are deliberately NOT declared dead. */
export function lockedPawnDraw(board: Chess): boolean {
  // En-passant may open a supposedly fixed wall even when every forward
  // square is occupied. Keep the position live while that right exists.
  if (board.fen().split(" ")[3] !== "-") return false;
  const cells = board.board().flat();
  const pawns = cells.flatMap((p, i) => (p?.type === "p" ? [{ ...p, i }] : []));
  if (
    pawns.length < 2 ||
    cells.some((p) => p && p.type !== "p" && p.type !== "k")
  )
    return false;
  const attacks = (color: Color) => {
    const set = new Set<number>();
    for (const p of pawns.filter((p) => p.color === color)) {
      const y = Math.floor(p.i / 8) + (color === "w" ? -1 : 1);
      for (const dx of [-1, 1]) {
        const x = (p.i % 8) + dx;
        if (x >= 0 && x < 8 && y >= 0 && y < 8) set.add(y * 8 + x);
      }
    }
    return set;
  };
  for (const p of pawns) {
    const front = p.i + (p.color === "w" ? -8 : 8);
    if (front < 0 || front >= 64 || cells[front]?.type !== "p") return false;
    for (const dx of [-1, 1]) {
      if ((p.i % 8) + dx < 0 || (p.i % 8) + dx >= 8) continue;
      const target = cells[front + dx];
      if (target && target.color !== p.color) return false;
    }
  }
  for (const color of ["w", "b"] as const) {
    const danger = attacks(color === "w" ? "b" : "w");
    const start = cells.findIndex((p) => p?.type === "k" && p.color === color);
    if (start < 0 || danger.has(start)) return false;
    const seen = new Set([start]),
      queue = [start];
    while (queue.length) {
      const at = queue.pop()!;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const x = (at % 8) + dx,
            y = Math.floor(at / 8) + dy;
          if (x < 0 || x > 7 || y < 0 || y > 7) continue;
          const next = y * 8 + x,
            piece = cells[next];
          if (danger.has(next) || seen.has(next)) continue;
          if (piece?.type === "p") {
            if (piece.color !== color) return false;
            continue;
          }
          seen.add(next);
          queue.push(next);
        }
    }
  }
  return true;
}

/** Proves inability only. Unknown positions keep the usual flag-loss result. */
export function cannotMate(board: Chess, color: Color): boolean {
  if (board.isInsufficientMaterial() || lockedPawnDraw(board)) return true;
  const pieces = board
    .board()
    .flat()
    .filter((p) => p !== null);
  const own = pieces.filter((p) => p.color === color && p.type !== "k");
  if (!own.length) return true;
  return (
    own.length === 1 &&
    (own[0].type === "b" || own[0].type === "n") &&
    pieces.filter((p) => p.color !== color).length === 1
  );
}
