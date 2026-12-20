import test from "node:test";
import assert from "node:assert/strict";
import { rank, seven, Stud } from "../server/stud.ts";
import { ranks } from "../shared/games.ts";

const cards = (text: string) =>
  text.split(" ").map((s) => {
    const suit = "cdhs".indexOf(s.at(-1)!);
    const n = ranks.indexOf(s.slice(0, -1));
    assert(n >= 0 && suit >= 0);
    return 13 * suit + n;
  });

const opening = ["Kc Kd Ah 9s 7d 5c 2h", "Kh Ks Qh 10s 8d 6c 3h"] as const;
function finish(first: string, second: string) {
  const g = new Stud(["두부집", "두부밥", "민트"]);
  g.hands = [cards(first), cards(second), cards("Ac 2c 3c 4c 5c 6c 7c")]; // folded even if strongest
  g.folded[2] = true;
  g.finish();
  const v = g.view(1).stud?.verdict!;
  assert.equal(v.kind, "showdown");
  assert.deepEqual(v.hands.map((h) => h.seat).toSorted(), [0, 1]);
  for (const h of v.hands) {
    assert.equal(h.cards.length, 5);
    assert.equal(new Set(h.cards).size, 5);
    assert(h.cards.every((c) => g.hands[h.seat].includes(c)));
    assert.equal(rank(h.cards), seven(g.hands[h.seat]));
  }
  assert.deepEqual(g.view(0).stud?.verdict, v);
  assert.deepEqual(g.view(2).stud?.verdict, v);
  assert.deepEqual(g.view(1).stats[2].cards, [
    -1,
    -1,
    ...g.hands[2].slice(2, 6),
    -1,
  ]);
  return { g, v };
}
const comparisons = [
  ["first kicker", ...opening, "첫 번째 키커", "A", "Q"],
  [
    "last kicker",
    "Kc Kd Ah 9s 7d 5c 2h",
    "Kh Ks As 9c 6d 4h 3c",
    "세 번째 키커",
    "7",
    "6",
  ],
  [
    "pair rank",
    "Kc Kd Ah 9s 7d 5c 2h",
    "Qh Qs As 10s 8d 6c 3h",
    "페어",
    "K",
    "Q",
  ],
  [
    "category before kicker",
    "Kc Kd Ah 9s 7d 5c 2h",
    "Kh Qs 10h 9c 8d 6c 3h",
    "족보 순위",
    "원 페어",
    "하이 카드",
  ],
  [
    "lower pair",
    "Ac Ad Kh Ks 7d 5c 2h",
    "Ah As Qd Qc 10h 8d 3s",
    "낮은 페어",
    "K",
    "Q",
  ],
  [
    "full house pair",
    "Ac Ad Ah Kd Ks 5c 2h",
    "As Ac Ad Qh Qs 8d 3s",
    "페어",
    "K",
    "Q",
  ],
  [
    "quads kicker",
    "Ac Ad Ah As Ks 5c 2h",
    "Ac Ad Ah As Qs 6c 3h",
    "첫 번째 키커",
    "K",
    "Q",
  ],
  [
    "wheel loses to six",
    "2c 3d 4h 5s 6d Kc 9h",
    "Ac 2d 3h 4s 5d Qc 8h",
    "가장 높은 카드",
    "6",
    "5",
  ],
  [
    "flush second card",
    "Ac Kc 7c 5c 2c 9d 8h",
    "Ah Qh 10h 8h 3h 7d 4s",
    "두 번째 높은 카드",
    "K",
    "Q",
  ],
];
for (const [name, a, b, label, high, low] of comparisons)
  test("Stud evidence: " + name, () => {
    const { g, v } = finish(a, b);
    assert.equal(g.outcomes, undefined);
    assert(g.between);
    assert.equal(v.decision.kind, "comparison");
    assert.equal(v.decision.title, label);
    assert.deepEqual(v.decision.first, { seat: 0, value: high });
    assert.deepEqual(v.decision.second, { seat: 1, value: low });
    if (name === "first kicker") assert.equal(v.decision.shared, "K 원 페어");
    if (name === "wheel loses to six")
      assert.equal(v.hands[1].cards.at(-1), cards("Ac")[0]);
  });
test("equal best five split independently of suits or unused sixth and seventh cards", () => {
  const { g, v } = finish("Kc Kd Ah 9s 7d 5c 2h", "Kh Ks Ad 9c 7h 6d 3s");
  assert.deepEqual(v.decision, { kind: "tie" });
  assert.equal(g.outcomes, undefined);
  assert(g.between);
  assert.equal(
    g.chips.reduce((a, b) => a + b, 0),
    120,
  );
});
test("no verdict until settlement and no best five, rank hints or private cards for an uncontested pot", () => {
  const g = new Stud(["두부집", "두부밥"]);
  assert.equal(g.view(1).stud?.verdict, undefined);
  const folded = g.turn;
  assert(g.act(folded, "fold"));
  for (const seat of [0, 1])
    assert.deepEqual(g.view(seat).stud?.verdict, { kind: "uncontested" });
  assert.deepEqual(g.view(folded).stats[1 - folded].cards, [
    -1,
    -1,
    g.hands[1 - folded][2],
  ]);
  assert.deepEqual(g.view(1 - folded).stats[folded].cards, [
    -1,
    -1,
    g.hands[folded][2],
  ]);
});
