import { useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import type { ActiveCue } from "./cues.ts";
import chipImage from "./media/card-print/cast-clay.webp";
import "./stud-chips.css";

const stacks = [
  { x: 71, y: 47, min: 9, max: 6, finish: "brick" },
  { x: 26, y: 61, min: 1, max: 7, finish: "spruce" },
  { x: 55, y: 77, min: 5, max: 6, finish: "brass" },
] as const;

// A rendered clay counter, repeated in three overlapping piles. The rules
// and the printed pot total remain authoritative; this is only dimensional art.
export function StudChips({
  pot,
  cue,
  finished,
  revision,
}: {
  pot: number;
  cue?: ActiveCue;
  finished: boolean;
  revision: number;
}) {
  const previous = useRef(pot);
  const increasedAt = useRef<number | undefined>(undefined);
  const [drop, setDrop] = useState<number>();
  useLayoutEffect(() => {
    if (pot > previous.current) increasedAt.current = revision;
    previous.current = pot;
    if (
      !finished &&
      cue?.id === revision &&
      (cue.kind === "chip" || cue.street) &&
      increasedAt.current === revision
    )
      setDrop(cue.id);
  }, [cue, finished, pot, revision]);

  return (
    <div className="studClay" aria-hidden="true" data-empty={pot === 0}>
      {pot > 0 &&
        stacks.map(({ x, y, min, max, finish }) => {
          if (pot < min) return null;
          const count = Math.min(max, 1 + Math.floor((pot - min) / 6));
          return (
            <span
              key={min}
              className="studClayStack"
              style={{ left: x + "%", top: y + "%" }}
              data-chip-stack
              data-clay-color={finish}
            >
              {Array.from({ length: count }, (_, i) => (
                <img
                  src={chipImage}
                  alt=""
                  draggable={false}
                  decoding="async"
                  key={i}
                  style={{ "--clay-layer": i } as CSSProperties}
                  data-clay-chip
                />
              ))}
            </span>
          );
        })}
      {!finished && drop !== undefined && (
        <img
          className="studClayDrop"
          key={drop}
          src={chipImage}
          alt=""
          draggable={false}
          decoding="async"
        />
      )}
    </div>
  );
}
