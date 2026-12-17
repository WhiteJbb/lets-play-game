import { BookOpen, ChevronDown } from "lucide-react";
import { catalog } from "../shared/games.ts";
import type { Id } from "../shared/games.ts";
export const seats = (id: Id) => {
  const { min, max } = catalog[id];
  return (min === max ? min : min + "–" + max) + "인";
};
export function Rules({ game }: { game: Id }) {
  return (
    <details className="rules">
      <summary>
        <BookOpen size={17} />
        게임 방법
        <ChevronDown size={15} />
      </summary>
      <ol>
        {catalog[game].rules.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ol>
    </details>
  );
}
