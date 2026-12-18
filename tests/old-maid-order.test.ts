import assert from "node:assert/strict";
import test from "node:test";
import { OldMaid } from "../server/oldmaid.ts";
import { cardName } from "../shared/games.ts";

function table() {
  const g = new OldMaid(["솔", "달", "별"]);
  g.hands = [[0, 14], [28, 3, 52], [18, 6, 33]];
  g.turn = 0;
  g.target = 1;
  g.phase = "draw";
  return g;
}

test("Only an unoffered seat can submit a complete current private permutation", () => {
  const g = table();
  const key = g.view(2).maid!.arrangeKey!;
  const exposed = g.view(1);
  assert.equal(exposed.maid!.arrangeKey, undefined);
  assert.equal(g.view(1).moves.length, 0);
  for (const wrong of ["2,2,0", "2,1", "2,0,1,3", "2,0,3", "-1,0,1",
    "03,0,1", "0,1,2", "2,0,1,garbage", "11".repeat(90)]) {
    assert(!g.acceptsConcurrent(2,key + ":" + wrong));
    assert(!g.act(2,key + ":" + wrong));
  }
  assert(!g.act(0,key+":2,0,1"));
  assert(!g.act(1,key+":2,0,1"));
  assert(g.acceptsConcurrent(2,key+":2,0,1"));
  const cue = g.cue;
  assert(g.act(2,key+":2,0,1"));
  assert.deepEqual(g.view(2).hand,[33,18,6]);
  assert.equal(g.cue,cue);
  assert.equal(g.turn,0);
  assert(!g.act(2,key+":1,2,0"));
  assert.equal(g.view(0).receipt,undefined);
  assert.deepEqual(g.view(0).hand,[0,14]);
  assert.deepEqual(g.view(1).hand,[28,3,52]);
  assert(!("hands" in g.view(0) || "order" in g.view(0).maid!));
  assert(g.view(0).stats.every(row => row.cards === undefined));
  const one = table();
  one.hands[0] = [13];
  assert.equal(one.view(0).maid?.arrangeKey,undefined);
});

test("An unrelated reorder preserves the precise current pick; the next fan uses the owner's new order", () => {
  const g = table();
  const currentDraw = g.view(0).moves[0].key;
  const nextHolderKey = g.view(2).maid!.arrangeKey!;
  assert(g.act(2,nextHolderKey+":2,0,1"));
  assert(g.acceptsConcurrent(0,currentDraw));
  assert.deepEqual(g.view(2).hand, [33,18,6]);
  assert(g.act(0,currentDraw));
  assert.equal(g.target,2);
  assert.equal(g.turn,1);
  assert(!g.acceptsConcurrent(0,currentDraw));
  assert(!g.act(1,currentDraw));
  assert(!g.act(2,nextHolderKey+":0,2,1"));
  assert.equal(g.view(2).maid?.target,2);
  assert.equal(g.view(2).maid?.count,3);
  assert.equal(g.view(2).maid?.arrangeKey,undefined);
  const next = g.view(1).moves[0];
  assert.match(next.key,/^draw:0@/);
  assert(g.act(1,next.key));
  assert.deepEqual(g.view(1).hand, [3,52,33]);
  assert.match(g.view(1).receipt!,new RegExp(cardName(33)));
  assert.equal(g.view(2).receipt,undefined);
  assert(!g.view(0).receipt?.includes(cardName(33)));
  assert(!g.act(1,next.key));
  const other = table();
  assert(!other.act(0,currentDraw));
});
