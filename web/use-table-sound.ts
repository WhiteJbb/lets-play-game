import { useEffect, useRef, useState } from "react";
import type { Sound } from "./sound.ts";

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
  const engine = useRef<typeof import("./sound.ts") | undefined>(undefined);
  const enabled = useRef(on);
  const module = useRef<
    Promise<typeof import("./sound.ts") | undefined> | undefined
  >(undefined);
  useEffect(
    () => () => {
      const audio = ctx.current;
      ctx.current = null;
      if (audio) void audio.close().catch(() => {});
    },
    [],
  );
  function unlock(force = false) {
    if ((!force && !enabled.current) || !window.AudioContext) return;
    try {
      const audio = (ctx.current ??= new AudioContext());
      if (audio.state === "suspended") void audio.resume().catch(() => {});
      module.current ??= import("./sound.ts")
        .then((value) => (engine.current = value))
        .catch(() => {
          module.current = undefined;
          return undefined;
        });
    } catch {
      /* Sound is optional when unsupported. */
    }
  }
  function play(type: Sound) {
    if (!enabled.current || ctx.current?.state !== "running") return;
    engine.current?.makeSound(ctx.current, type);
  }
  function toggle() {
    const next = !enabled.current;
    enabled.current = next;
    change(next);
    try {
      localStorage.setItem(setting, next ? "on" : "off");
    } catch {}
    if (next) unlock(true);
    else if (ctx.current) {
      const previous = ctx.current;
      ctx.current = null;
      void previous.close().catch(() => {});
    }
  }
  return { on, toggle, unlock: () => unlock(), play };
}
