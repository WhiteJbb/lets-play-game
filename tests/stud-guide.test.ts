import test from "node:test";
import assert from "node:assert/strict";
import { ranks } from "../shared/games.ts";
import { bestFive, rank, studHandPreview } from "../shared/stud-ranking.ts";
import { Stud, seven } from "../server/stud.ts";

const cards = (notation: string) =>
  notation
    .split(" ")
    .map((c) => "cdhs".indexOf(c.at(-1)!) * 13 + ranks.indexOf(c.slice(0, -1)));

test("Stud guide: all ten displayed ranks descend in actual settlement order", () => {
  const hands = [
    ["10s Js Qs Ks As", "로열 플러시"],
    ["5h 6h 7h 8h 9h", "스트레이트 플러시"],
    ["Qc Qd Qh Qs 4c", "포카드"],
    ["8c 8d 8s Jc Jh", "풀하우스"],
    ["Ad Jd 8d 6d 2d", "플러시"],
    ["4c 5d 6h 7s 8c", "스트레이트"],
    ["7c 7d 7h Qs 3d", "트리플"],
    ["Kc Kd 5h 5s Jc", "투 페어"],
    ["9c 9h Ad Js 6d", "원 페어"],
    ["As Qh 9c 6s 3h", "하이 카드"],
  ];
  let prev = Infinity;
  for (const [notation, name] of hands) {
    const hand = cards(notation);
    const preview = studHandPreview(hand)!;
    assert.equal(preview.name, name);
    assert.equal(preview.royal, name === "로열 플러시");
    assert.equal(preview.score, rank(hand));
    assert(preview.score < prev);
    prev = preview.score;
  }
});

test("Stud guide: no speculation from early, hidden, duplicate, or invalid cards; update made cards and kickers", () => {
  const h = cards("Kc Kd Ac 10c Jc Qc Kh");
  for (const hand of [
    [],
    h.slice(0, 3),
    h.slice(0, 4),
    [...h.slice(0, 4), -1],
    [...h.slice(0, 4), h[0]],
    [...h.slice(0, 4), 52],
  ])
    assert.equal(studHandPreview(hand), undefined);
  const fifth = studHandPreview(h.slice(0, 5))!;
  assert.equal(fifth.name, "원 페어");
  assert.deepEqual(fifth.made, cards("Kc Kd"));
  assert.deepEqual(fifth.kickers, cards("Ac Jc 10c"));
  for (const count of [6, 7]) {
    const p = studHandPreview(h.slice(0, count))!;
    assert.equal(p.name, "로열 플러시");
    assert.deepEqual(p.made, cards("Ac Kc Qc Jc 10c"));
    assert.deepEqual(p.kickers, []);
  }
});

test("Stud guide: wheels, competing flushes, full houses and suit ties match settlement", () => {
  const wheel = studHandPreview(cards("Ac 2d 3h 4s 5d Qc 8h"))!;
  const sixHigh = studHandPreview(cards("Ac 2d 3h 4s 5d 6c 8h"))!;
  assert.deepEqual(wheel.cards, cards("5d 4s 3h 2d Ac"));
  assert(sixHigh.score > wheel.score);
  const flush = studHandPreview(cards("Ac 2c Kc Qc 8c 10c 9c"))!;
  assert.deepEqual(flush.cards, cards("Ac Kc Qc 10c 9c"));
  const full = studHandPreview(cards("Kc Kd Ks 2h 2c 2d Ac"))!;
  assert.equal(full.name, "풀하우스");
  assert.deepEqual(full.ranks, [13, 2]);
  assert.equal(
    studHandPreview(cards("Kc Kd Ah 9s 7d 5c 2h"))!.score,
    studHandPreview(cards("Kh Ks Ad 9c 7h 6d 3s"))!.score,
  );
});

test("Stud guide: exact seven-card score and ordered subset match the prior settlement traversal", () => {
  let seed = 1517;
  for (let run = 0; run < 2000; run++) {
    const deck = Array.from({ length: 52 }, (_, i) => i);
    const hand = Array.from({ length: 7 }, () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return deck.splice(seed % deck.length, 1)[0];
    });
    let score = -1,
      subset: number[] = [];
    for (let i = 0; i < 7; i++)
      for (let j = i + 1; j < 7; j++) {
        const c = hand.filter((_, k) => k !== i && k !== j);
        const rankScore = rank(c);
        if (rankScore > score) {
          score = rankScore;
          subset = c;
        }
      }
    assert.equal(seven(hand), score);
    assert.deepEqual(bestFive(hand).cards.toSorted(), subset.toSorted());
  }
});

test("Stud guide: clients have only own private dealt hand; settlement never unmucks a fold", () => {
  const g = new Stud(["A", "B", "C"]);
  g.street = 7;
  g.hands = [
    cards("Kc Kd Ac 10c Jc Qc Kh"),
    cards("Ah As 2c 4c 7c 4d 5h"),
    cards("Ad Js 2h 3s 7s 4h 8d"),
  ];
  for (const view of [0, 1, 2]) {
    const own = g.view(view);
    assert.deepEqual(own.hand, g.hands[view]);
    for (const other of [0, 1, 2].filter((p) => p !== view))
      assert.deepEqual(own.stats[other].cards, [
        -1,
        -1,
        ...g.hands[other].slice(2, 6),
        -1,
      ]);
    assert(!own.stud?.verdict);
  }
  g.folded[0] = true;
  g.finish();
  const other = g.view(1);
  assert.deepEqual(other.stats[0].cards, [
    -1,
    -1,
    ...g.hands[0].slice(2, 6),
    -1,
  ]);
  const verdict = other.stud?.verdict;
  assert(verdict?.kind === "showdown");
  assert(!verdict.hands.some(({ seat }) => seat === 0));
  for (const { seat, cards } of verdict.hands)
    assert.deepEqual(cards, studHandPreview(g.hands[seat])?.cards);
});
