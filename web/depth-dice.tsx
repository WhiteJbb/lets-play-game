import type { CSSProperties } from "react";
import { Pips } from "./art.tsx";
import "./depth-dice.css";

const axes = [
  [0, 0],
  [0, 0], // front
  [-90, 0], // top
  [0, -90], // right
  [0, 90], // left
  [90, 0], // bottom
  [0, 180], // back
];
const sides = ["front", "top", "right", "left", "bottom", "back"] as const;
// Matches the browser's layout capabilities rather than guessing a device model.
const depthSupported =
  typeof CSS !== "undefined" &&
  CSS.supports("transform-style", "preserve-3d") &&
  CSS.supports("width", "1cqw");

export function DiceFace({
  value,
  ordinal,
  rolling,
  kept = false,
}: {
  value: number;
  ordinal: number;
  rolling: boolean;
  kept?: boolean;
}) {
  const [x, y] = axes[value] ?? [0, 0];
  const spin = ordinal % 2 ? -1 : 1;
  const style = {
    "--roll-x": x + "deg",
    "--roll-y": y + "deg",
    "--spin-x": 360 * spin + "deg",
    "--spin-y": 720 * spin + "deg",
    "--hop-x": ((ordinal % 3) - 1) * 8 + "px",
    "--roll-time": 320 + (ordinal % 5) * 19 + "ms",
  } as CSSProperties;

  return (
    <span
      className={"die depthDie" + (kept ? " saved" : "")}
      data-depth={depthSupported}
      data-rolling={rolling && !kept}
      data-result-face={value}
      style={style}
    >
      <span className="flatDie">
        <Pips num={value} />
      </span>
      <span className="diceFoot" aria-hidden="true" />
      {depthSupported && (
        <span className="diceJourney" aria-hidden="true">
          <span className="diceCube">
            {sides.map((side, i) => (
              <span
                key={side}
                className="diceFace"
                data-side={side}
                data-die-face={i + 1}
              >
                <Pips num={i + 1} />
              </span>
            ))}
            <span className="diceCore" />
          </span>
        </span>
      )}
    </span>
  );
}
