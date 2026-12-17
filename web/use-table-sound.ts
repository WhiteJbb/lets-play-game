import { useEffect, useRef, useState } from "react";
import type { Sound } from "./sound-cues.ts";

const setting = "hanpan.sfx";
const stored = () => {
  try {
    return localStorage.getItem(setting) === "on";
  } catch {
    return false;
  }
};

export function useTableSound() {
  const [on, change] = useState(stored);
  const ctx = useRef<AudioContext | null>(null);
  const enabled = useRef(on);
  const module = useRef<Promise<typeof import("./sound.ts")> | undefined>(
    undefined,
  );
  const lastCue = useRef(0);
  function close() {
    lastCue.current++;
    const audio = ctx.current;
    ctx.current = null;
    if (audio) void audio.close().catch(() => {});
  }
  useEffect(() => () => close(), []);
  function preload(audio: AudioContext) {
    module.current ??= import("./sound.ts").catch((error) => {
      module.current = undefined;
      throw error;
    });
    return module.current.then(async (engine) => {
      const sample = await engine.prepareSound(audio);
      return { engine, sample };
    });
  }
  function unlock(force = false) {
    if ((!force && !enabled.current) || !window.AudioContext) return;
    try {
      const audio = (ctx.current ??= new AudioContext());
      if (audio.state === "suspended") void audio.resume().catch(() => {});
      void preload(audio).catch(() => {});
    } catch {
      /* Sound is optional when unsupported. */
    }
  }
  function play(type: Sound, delay = 0) {
    const audio = ctx.current;
    if (!enabled.current || !audio) return;
    const cue = ++lastCue.current;
    const target = performance.now() + delay;
    // Drop superseded cues instead of replaying a burst after the sample loads.
    void preload(audio)
      .then(({ engine, sample }) => {
        if (
          cue === lastCue.current &&
          enabled.current &&
          audio === ctx.current &&
          audio.state === "running"
        )
          engine.makeSound(audio, sample, type, target - performance.now());
      })
      .catch(() => {});
  }
  function toggle() {
    const next = !enabled.current;
    enabled.current = next;
    change(next);
    try {
      localStorage.setItem(setting, next ? "on" : "off");
    } catch {}
    if (next) unlock(true);
    else close();
  }
  return { on, toggle, unlock: () => unlock(), play };
}
