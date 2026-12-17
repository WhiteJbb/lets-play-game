import test from "node:test";
import assert from "node:assert/strict";
import { destinations, Yut } from "../server/yut.ts";
import { YUT_DONE } from "../shared/classics.ts";

const players = ["솔", "달"];
test("Yut exact and up to four-step overshoot offer one gate; one result moves every stacked piece once", () => {
  for (const steps of [1, 2, 3, 4, 5]) {
    const yut = new Yut(players);
    yut.rolling = false;
    yut.bank = [steps, steps];
    yut.positions = [
      [20, 20, 20, 0],
      [17, 17, 0, 0],
    ];
    const key = `put:20:${steps}:${YUT_DONE}`;
    assert.deepEqual(destinations(20, steps), [YUT_DONE]);
    assert.equal(yut.view(0).moves.filter((m) => m.key === key).length, 1);
    assert.deepEqual(yut.view(1).moves, []);
    assert(!yut.act(1, key));
    assert(yut.act(0, key));
    assert.deepEqual(yut.positions[0], [YUT_DONE, YUT_DONE, YUT_DONE, 0]);
    assert.deepEqual(yut.bank, [steps]);
    assert.equal(yut.last, YUT_DONE);
    assert(!yut.act(0, key));
    assert.equal(yut.cue.index, 1);
    assert.deepEqual(yut.view(1).yut?.positions, yut.positions);
  }
  assert.deepEqual(destinations(18, 2), [20]);
  assert.deepEqual(destinations(18, 3), [YUT_DONE]);
  assert.deepEqual(destinations(18, 4), [YUT_DONE]);
  assert.deepEqual(destinations(29, 1), [20]);
  assert.deepEqual(destinations(29, 2), [YUT_DONE]);
  assert.deepEqual(destinations(29, 5), [YUT_DONE]);
});
test("Yut captures a whole team stack, stacks own pieces, then scores every fourth token only once", () => {
  const yut = new Yut(players);
  yut.rolling = false;
  yut.bank = [1, 5];
  yut.positions = [
    [17, 17, 18, 18],
    [18, 18, 18, 0],
  ];
  assert(yut.act(0, "put:17:1:18"));
  assert.deepEqual(yut.positions, [
    [18, 18, 18, 18],
    [0, 0, 0, 0],
  ]);
  assert.deepEqual(yut.bank, [5]);
  assert.equal(yut.rolling, true);
  assert.deepEqual(
    yut.view(0).moves.map((m) => m.key),
    ["roll"],
  );
  yut.throwSticks([1, 0, 0, 0]);
  assert(yut.act(0, "put:18:5:30"));
  assert.deepEqual(yut.positions[0], [30, 30, 30, 30]);
  assert.deepEqual(yut.bank, [1]);
  assert.deepEqual(yut.outcomes, ["win", "loss"]);
  assert(!yut.act(0, "put:18:5:30"));
  assert.equal(yut.cue.index, 2);
});

test("second blue teammate controls the same physical stack in four-seat Yut", () => {
  const yut = new Yut(["솔", "달", "빛", "밤"]);
  yut.turn = 2;
  yut.rolling = false;
  yut.bank = [1];
  yut.positions = [
    [17, 17, 18, 0],
    [20, 20, 0, 0],
  ];
  assert.equal(yut.view(0).moves.length, 0);
  assert(yut.act(2, "put:17:1:18"));
  for (let seat = 0; seat < 4; seat++)
    assert.deepEqual(yut.view(seat).yut?.positions[0], [18, 18, 18, 0]);
});
