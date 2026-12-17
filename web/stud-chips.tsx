import { useId, useLayoutEffect, useRef, useState } from "react";
import type { ActiveCue } from "./cues.ts";
import "./stud-chips.css";

const stacks = [
  { x: 124, y: 57, min: 9, max: 6, color: "#486961" },
  { x: 45, y: 72, min: 1, max: 7, color: "#a95546" },
  { x: 95, y: 91, min: 5, max: 6, color: "#887b4f" },
] as const;

// The pile is a compact illustration of the pot, not a second counter.
// All chips share one silhouette and omit denominations.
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
  const id = useId();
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

  const chip = "#" + id;
  return (
    <svg
      className="studClay"
      viewBox="0 0 174 118"
      aria-hidden="true"
      focusable="false"
      data-empty={pot === 0}
    >
      <defs>
        <linearGradient id={id + "-side"} x1="0" x2="1" y1="0" y2="0">
          <stop stopColor="#000" stopOpacity=".46" />
          <stop offset=".38" stopColor="#000" stopOpacity=".12" />
          <stop offset=".68" stopColor="#000" stopOpacity=".23" />
          <stop offset="1" stopColor="#000" stopOpacity=".59" />
        </linearGradient>
        <linearGradient id={id + "-face"} x1=".08" y1=".04" x2=".95" y2=".96">
          <stop stopColor="#fff" stopOpacity=".33" />
          <stop offset=".55" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#191b17" stopOpacity=".29" />
        </linearGradient>
        <radialGradient id={id + "-shadow"}>
          <stop stopColor="#0a1510" stopOpacity=".88" />
          <stop offset="1" stopColor="#0a1510" stopOpacity="0" />
        </radialGradient>
        <g id={id}>
          <path d="M-32 0V6A32 14 0 0 0 32 6V0Z" fill="currentColor" />
          <path
            d="M-24 9v5m14-2v6m20-6v6m14-9v5"
            stroke="#c3ad86"
            strokeOpacity=".8"
            strokeWidth="3.2"
          />
          <path
            d="M-32 0V6A32 14 0 0 0 32 6V0Z"
            fill={`url(${chip}-side)`}
            stroke="#242b24"
            strokeWidth=".7"
          />
          <ellipse
            rx="32"
            ry="14"
            fill="currentColor"
            stroke="#292e26"
            strokeWidth="1"
          />
          <ellipse rx="31" ry="13" fill={`url(${chip}-face)`} />
          <ellipse
            rx="28.4"
            ry="11.2"
            fill="none"
            stroke="#e8d7b3"
            strokeWidth="4.4"
            strokeDasharray="8 10"
            pathLength="108"
          />
          <ellipse
            rx="22.9"
            ry="9.4"
            fill="none"
            stroke="#ecdcb9"
            strokeOpacity=".54"
            strokeWidth=".75"
          />
          <ellipse
            rx="18.4"
            ry="7.4"
            fill="#23352c"
            fillOpacity=".39"
            stroke="#191f1b"
            strokeOpacity=".5"
            strokeWidth=".65"
          />
          <path
            d="M0-5.2 3-1.35 9 0 3 1.35 0 5.2-3 1.35-9 0-3-1.35Z"
            fill="#f0ddae"
            fillOpacity=".83"
          />
        </g>
      </defs>
      {pot > 0 &&
        stacks.map(({ x, y, min, max, color }) => {
          const count = Math.min(max, 1 + Math.floor((pot - min) / 6));
          if (pot < min) return null;
          return (
            <g
              key={min}
              transform={`translate(${x} ${y})`}
              color={color}
              data-chip-stack
            >
              <ellipse
                cx="4"
                cy="13"
                rx="38"
                ry="13"
                fill={`url(${chip}-shadow)`}
              />
              {Array.from({ length: count }, (_, i) => (
                <use key={i} href={chip} y={-i * 6} data-clay-chip />
              ))}
            </g>
          );
        })}
      {!finished && drop !== undefined && (
        <g className="studClayDropAt" key={drop} transform="translate(46 39)">
          <use className="studClayDrop" href={chip} color="#577b67" />
        </g>
      )}
    </svg>
  );
}
