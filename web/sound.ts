import type { CueKind } from "../shared/games.ts";

export type Sound = CueKind | "finish" | "enable";
const buffers = new WeakMap<AudioContext, AudioBuffer>();
function material(
  ctx: AudioContext,
  when: number,
  length: number,
  gain: number,
  hz: number,
) {
  let buffer = buffers.get(ctx);
  if (!buffer) {
    buffer = ctx.createBuffer(
      1,
      Math.floor(ctx.sampleRate * 0.23),
      ctx.sampleRate,
    );
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    buffers.set(ctx, buffer);
  }
  const source = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    envelope = ctx.createGain();
  source.buffer = buffer;
  filter.type = "lowpass";
  filter.frequency.value = hz;
  envelope.gain.setValueAtTime(gain, when);
  envelope.gain.exponentialRampToValueAtTime(0.001, when + length);
  source.connect(filter).connect(envelope).connect(ctx.destination);
  source.start(when, 0, length);
}
function wood(
  ctx: AudioContext,
  when: number,
  hz: number,
  length: number,
  volume = 0.055,
) {
  const osc = ctx.createOscillator(),
    gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(hz, when);
  osc.frequency.exponentialRampToValueAtTime(hz * 0.68, when + length);
  gain.gain.setValueAtTime(0.001, when);
  gain.gain.exponentialRampToValueAtTime(volume, when + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.001, when + length);
  osc.connect(gain).connect(ctx.destination);
  osc.start(when);
  osc.stop(when + length);
}
export function makeSound(ctx: AudioContext, type: Sound) {
  const t = ctx.currentTime + 0.01;
  if (type === "roll") {
    [0, 0.037, 0.081, 0.145].forEach((d, i) => {
      wood(ctx, t + d, 185 + i * 36, 0.065, 0.06);
      material(ctx, t + d, 0.05, 0.035, 1550);
    });
  } else if (type === "deal" || type === "reveal") {
    [0, 0.062, 0.125].forEach((d) => material(ctx, t + d, 0.07, 0.056, 3650));
  } else if (type === "play" || type === "draw") {
    material(
      ctx,
      t,
      type === "draw" ? 0.13 : 0.085,
      0.075,
      type === "draw" ? 4700 : 2500,
    );
    if (type === "play") wood(ctx, t + 0.02, 149, 0.075);
  } else if (type === "place" || type === "chip") {
    const chip = type === "chip";
    wood(ctx, t, chip ? 905 : 280, 0.086);
    material(ctx, t, 0.043, 0.056, chip ? 5700 : 1250);
  } else if (type === "finish") {
    [392, 523, 660].forEach((hz, i) =>
      wood(ctx, t + i * 0.086, hz, 0.23, 0.037),
    );
  } else {
    wood(
      ctx,
      t,
      type === "score" ? 510 : type === "keep" ? 440 : 295,
      0.092,
      0.034,
    );
  }
}
