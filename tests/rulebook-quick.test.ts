import assert from "node:assert/strict";
import { test } from "node:test";
import { ids } from "../shared/games.ts";
import { books } from "../web/rulebook-content.ts";
import { quickRulebook } from "../web/rulebook-quick.ts";

test("every game keeps its full reference and adds three plain-language actions", () => {
  for (const id of ids) {
    const quick = quickRulebook(id);
    assert.equal(quick.steps.length, 3, id);
    assert(quick.goal.trim().length > 0, id);
    assert(quick.exception.trim().length > 0, id);
    assert(
      quick.steps.every((step) => step.trim().length > 0),
      id,
    );
    assert(books[id]?.example.trim().length > 0, id);
    for (const detail of ["setup", "turn", "actions", "scoring"] as const)
      assert(books[id]?.[detail].length > 0, id + " " + detail);
  }
});

test("the two long games never show old scoring or currency in their new edition memos", () => {
  assert.match(
    quickRulebook("journey", { legacyJourney: true }).goal,
    /10년.*배지/,
  );
  assert.match(quickRulebook("journey").goal, /일곱 갈림길.*은퇴.*순자산/);
  assert.doesNotMatch(quickRulebook("journey").goal, /배지|10년/);
  assert.match(quickRulebook("market").goal, /8라운드.*칩/);
  assert.deepEqual(
    quickRulebook("world-trip", { legacyMarket: true }),
    quickRulebook("market"),
  );
  assert.match(quickRulebook("world-trip").goal, /현금.*도시.*순자산/);
  assert.doesNotMatch(quickRulebook("world-trip").goal, /8라운드|칩/);
});
