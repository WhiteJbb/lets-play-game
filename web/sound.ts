import { foley } from "./foley-atlas.ts";
import type { Sound } from "./sound-cues.ts";
import sampleUrl from "./media/table-foley.mp3";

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

type Deck = {
  last: Partial<Record<Sound, number>>;
  live: Set<AudioBufferSourceNode>;
};
const decks = new WeakMap<AudioContext, Deck>();
export function makeSound(
  ctx: AudioContext,
  buffer: AudioBuffer,
  type: Sound,
  delay = 0,
) {
  const takes = foley[type];
  const deck = decks.get(ctx) ?? {
    last: {},
    live: new Set<AudioBufferSourceNode>(),
  };
  decks.set(ctx, deck);
  const prior = deck.last[type];
  const index =
    prior === undefined
      ? Math.floor(Math.random() * takes.length)
      : (prior + 1 + Math.floor(Math.random() * (takes.length - 1))) %
        takes.length;
  deck.last[type] = index;
  const [start, duration] = takes[index];
  // Preserve quiet headroom even for rapid confirmed clicks. Shed cues may
  // overlap a quiet paper tail, but won't accumulate an entire table's replay.
  if (deck.live.size >= 3) return;
  const sample = ctx.createBufferSource(),
    volume = ctx.createGain();
  const rate = 0.975 + Math.random() * 0.05;
  const now = ctx.currentTime + Math.max(0, delay / 1000);
  const end = now + duration / rate;
  sample.buffer = buffer;
  sample.playbackRate.value = rate;
  const level = 0.77 + Math.random() * 0.09;
  volume.gain.setValueAtTime(0, now);
  volume.gain.linearRampToValueAtTime(level, now + 0.004);
  volume.gain.setValueAtTime(level, end - 0.016);
  volume.gain.linearRampToValueAtTime(0, end);
  deck.live.add(sample);
  sample.onended = () => {
    deck.live.delete(sample);
    sample.disconnect();
    volume.disconnect();
  };
  sample.connect(volume).connect(ctx.destination);
  sample.start(now, start, duration);
}
