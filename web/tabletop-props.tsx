import { useId } from "react";
import type { Tile } from "../shared/games.ts";

const dots = [
  [],
  [4],
  [0, 8],
  [0, 4, 8],
  [0, 2, 6, 8],
  [0, 2, 4, 6, 8],
  [0, 2, 3, 5, 6, 8],
] as const;

export function MaterialBone({ tile }: { tile: Tile }) {
  const enamel = useId();
  return (
    <span className="bone materialBone" role="img" aria-label={tile.join("·")}>
      <svg
        className="boneSurface"
        viewBox="0 0 96 48"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <linearGradient id={enamel} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#fff3d5" />
            <stop offset="1" stopColor="#e9d5aa" />
          </linearGradient>
        </defs>
        {/* Draw one continuous moulded shell, not a border around each face. */}
        <rect className="boneEdge" x="1" y="4" width="94" height="43" rx="5" />
        <rect
          className="boneEnamel"
          x="1"
          y="1"
          width="94"
          height="42"
          rx="5"
          fill={`url(#${enamel})`}
        />
        <path className="boneBevel" d="M5 6a2 2 0 0 1 2-2h82a2 2 0 0 1 2 2" />
        <path className="boneDivider" d="M48 7v30" />
        {tile.map((face, half) => (
          <g className="boneHalf" key={half} data-face={face}>
            {dots[face].map((point) => (
              <circle
                key={point}
                data-pip=""
                cx={13 + (point % 3) * 11 + half * 48}
                cy={11 + Math.floor(point / 3) * 11}
                r="4.15"
              />
            ))}
          </g>
        ))}
      </svg>
    </span>
  );
}
