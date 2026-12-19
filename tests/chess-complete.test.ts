import test from "node:test";
import assert from "node:assert/strict";
import { Chess } from "chess.js";
import { ChessTable } from "../server/chess.ts";
import { lockedPawnDraw, cannotMate } from "../shared/chess-dead.ts";
import { rankResult } from "../server/rank-adapters.ts";
const names = ["백", "흑"];
const wall = "7k/8/1p1p1p1p/pPpPpPpP/P1P1P1P1/8/8/K7 w - - 0 1";

test("chess: off-turn resignation, rank forfeit, terminal idempotency", () => {
  const g = new ChessTable(names);
  assert(g.view(1).moves.some((m) => m.key === "chessResign"));
  assert(!g.act(2, "chessResign"));
  assert(g.act(1, "chessResign"));
  assert.deepEqual(g.outcomes, ["win", "loss"]);
  assert.equal(rankResult("chess", g)?.results[1].forfeit, true);
  assert(!g.act(0, "chessResign"));
});
test("chess: draw offer minimum, identity, decline/move expiry, cooldown and stale tokens", () => {
  const g = new ChessTable(names);
  assert(!g.act(0, "chessOffer"));
  assert(g.act(0, "put:52:36"));
  assert(g.act(1, "put:12:28"));
  assert(g.act(1, "chessOffer"));
  assert(!g.act(1, "chessAccept:1"));
  assert(!g.act(0, "chessAccept:2"));
  assert(g.act(0, "chessDecline:1"));
  assert(!g.act(1, "chessOffer"));
  assert(g.act(0, "chessOffer"));
  assert(g.act(0, "put:62:45"));
  assert(g.view(1).chessControl?.offer);
  assert(g.act(1, "put:1:18"));
  assert.equal(g.view(0).chessControl?.offer, undefined);
  assert(!g.act(1, "chessAccept:2"));
  assert(g.act(0, "put:61:34"));
  assert(g.act(1, "put:6:21"));
  assert(g.act(1, "chessOffer"));
  assert(g.act(0, "chessAccept:3"));
  assert.deepEqual(g.outcomes, ["draw", "draw"]);
  assert(rankResult("chess", g));
});
test("chess: monotonic time, invalid moves no increment, off-turn controls no pause, exact expiry", () => {
  let now = 0;
  const g = new ChessTable(names, undefined, () => now);
  g.setClock("3+2");
  now = 1000;
  assert(!g.act(1, "put:12:28"));
  assert.equal(g.view(0).chessControl?.remaining[0], 179000);
  assert(g.act(0, "put:52:36"));
  assert.equal(g.view(0).chessControl?.remaining[0], 181000);
  now = 2000;
  assert(g.act(1, "put:12:28"));
  now = 3000;
  assert(g.act(1, "chessOffer"));
  assert.equal(g.view(0).chessControl?.remaining[0], 180000);
  now = 183000;
  assert(g.expire());
  assert.deepEqual(g.outcomes, ["loss", "win"]);
  assert.equal(g.timeoutAt(), undefined);
  assert(!g.expire());
  assert(rankResult("chess", g));
});
test("chess: timeout/resign draw when other side has bare king, possible helpmate stays loss", () => {
  let now = 0;
  const g = new ChessTable(names, "7k/8/8/8/8/8/8/KR6 w - - 0 1", () => now);
  g.setClock("5+0");
  now = 300000;
  assert(g.expire());
  assert.deepEqual(g.outcomes, ["draw", "draw"]);
  const r = new ChessTable(names, "7k/8/8/8/8/8/8/KR6 w - - 0 1");
  assert(r.act(0, "chessResign"));
  assert.deepEqual(r.outcomes, ["draw", "draw"]);
  assert(!cannotMate(new Chess("7k/8/8/8/8/8/8/KNN5 w - - 0 1"), "w"));
  assert(!cannotMate(new Chess("7k/7p/8/8/8/8/8/KB6 w - - 0 1"), "w"));
});
test("chess: locked pawn wall sound proof and nearby live positions", () => {
  assert(lockedPawnDraw(new Chess(wall)));
  const g = new ChessTable(names, wall);
  assert.match(g.result!, /배치/);
  assert(rankResult("chess", g));
  for (const fen of [
    "7k/8/1p1p1p1p/pPpPpPpP/P1P1P1P1/8/R7/K7 w - - 0 1",
    "7k/8/1p1p1p2/pPpPpPpP/P1P1P1P1/8/8/K7 w - - 0 1",
    "7k/8/1p1p1p1p/pPpPpPpP/2P1P1P1/8/8/K7 w - - 0 1",
  ])
    assert(!lockedPawnDraw(new Chess(fen)));
  const started = performance.now();
  for (let i = 0; i < 1000; i++) lockedPawnDraw(g.board);
  assert(performance.now() - started < 1000);
});
