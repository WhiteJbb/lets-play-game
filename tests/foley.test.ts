import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, statSync } from "node:fs";
import { foley } from "../web/foley-atlas.ts";
import { soundForCue } from "../web/sound-cues.ts";
import type { ActiveCue } from "../web/cues.ts";
import type { Table } from "../shared/games.ts";

const sound = (
  kind: ActiveCue["kind"],
  extras?: Partial<ActiveCue>,
): ActiveCue => ({
  id: 1,
  kind,
  reveal: false,
  finish: false,
  actor: 0,
  ...extras,
});

test("foley has three separated takes per action and a bounded, single asset", () => {
  const offsets = Object.values(foley).flat();
  assert.equal(offsets.length, 51);
  let end = -0.04;
  for (const [offset, duration] of offsets) {
    assert(offset - end >= 0.039, "the encoder needs silence between samples");
    assert(duration >= 0.12 && duration <= 0.64);
    end = offset + duration;
  }
  const path = new URL("../web/media/table-foley.mp3", import.meta.url);
  assert(statSync(path).size < 118_000);
  assert(readFileSync(path, { encoding: "binary" }).length > 20_000);
});

test("only confirmed physical interactions choose one cue, with private holds silent to others", () => {
  assert.equal(soundForCue("stud", sound("turn"), undefined, 0), undefined);
  assert.equal(soundForCue("chess", sound("deal"), undefined, 0), undefined);
  assert.equal(soundForCue("stud", sound("deal"), undefined, 0)?.name, "deal");
  assert.equal(soundForCue("yut", sound("roll"), undefined, 0)?.name, "sticks");
  assert.equal(
    soundForCue("yacht", sound("roll"), { kept: [0, 1, 3] } as Table, 0)?.name,
    "roll-light",
  );
  assert.equal(
    soundForCue("domino", sound("draw"), undefined, 0)?.name,
    "tile",
  );
  assert.equal(
    soundForCue("gomoku", sound("place"), undefined, 0)?.name,
    "stone",
  );
  assert.equal(
    soundForCue("janggi", sound("place"), undefined, 0)?.name,
    "wood",
  );
  assert.equal(soundForCue("liar", sound("reveal"), undefined, 0)?.name, "cup");
  assert.equal(soundForCue("yacht", sound("keep"), undefined, 1), undefined);
  assert.equal(soundForCue("yacht", sound("keep"), undefined, 0)?.name, "keep");
  assert.equal(
    soundForCue(
      "blackjack",
      sound("reveal", { finish: true, reveal: true }),
      { outcome: "loss" } as Table,
      0,
    )?.name,
    "finish-loss",
  );
});
