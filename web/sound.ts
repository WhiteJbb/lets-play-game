import type { CueKind } from "../shared/games.ts";
import sampleUrl from "./media/table-foley.mp3";

export type Sound = CueKind | "finish" | "finish-draw" | "finish-loss";
const slots = [
  "deal",
  "play",
  "draw",
  "roll",
  "keep",
  "score",
  "place",
  "reveal",
  "chip",
  "turn",
  "finish",
  "finish-draw",
  "finish-loss",
] as const satisfies readonly Sound[];
const bank = new WeakMap<AudioContext, Promise<AudioBuffer>>();
export function prepareSound(ctx: AudioContext) {
  let next = bank.get(ctx);
  if (!next) {
    next = fetch(sampleUrl, { cache: "force-cache" })
      .then((response) => {
        if (!response.ok) throw new Error("Sound unavailable");
        return response.arrayBuffer();
      })
      .then((bytes) => ctx.decodeAudioData(bytes))
      .catch((error) => {
        bank.delete(ctx);
        throw error;
      });
    bank.set(ctx, next);
  }
  return next;
}

export function makeSound(ctx: AudioContext, buffer: AudioBuffer, type: Sound) {
  const index = slots.indexOf(type);
  if (index < 0) return;
  const sample = ctx.createBufferSource();
  const volume = ctx.createGain();
  sample.buffer = buffer;
  volume.gain.value = 0.72;
  sample.connect(volume).connect(ctx.destination);
  sample.start(0, index / 2, 0.475);
}
