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
  return (
    <span className="bone materialBone" role="img" aria-label={tile.join("·")}>
      {tile.map((face, i) => (
        <span className="boneHalf" key={i} data-face={face} aria-hidden="true">
          <span className="bonePips">
            {Array.from({ length: 9 }, (_, point) => (
              <i
                key={point}
                data-pip={
                  (dots[face] as readonly number[] | undefined)?.includes(point)
                    ? "true"
                    : undefined
                }
              />
            ))}
          </span>
        </span>
      ))}
    </span>
  );
}
