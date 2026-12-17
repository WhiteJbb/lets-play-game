import { useEffect, useRef } from "react";
import { suits, type Move } from "../shared/games.ts";
import "./suit-picker.css";

export const suitNames = ["클로버", "다이아몬드", "하트", "스페이드"] as const;
export function SuitPicker({
  moves,
  locked,
  focus,
  move,
}: {
  moves: readonly Move[];
  locked: boolean;
  focus: boolean;
  move: (key: string) => void;
}) {
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!locked && focus && !document.querySelector("dialog[open]"))
      first.current?.focus({ preventScroll: true });
  }, [focus, locked]);

  return (
    <div className="suitPicker" role="group" aria-label="다음에 낼 카드 무늬">
      <strong>다음 무늬를 선택하세요</strong>
      <div className="suitPickerRail">
        {moves.map((option, i) => {
          const suit = Number(option.key.slice(5));
          return (
            <button
              className="suitTile"
              key={option.key}
              data-suit={suit}
              ref={i === 0 ? first : undefined}
              type="button"
              disabled={locked}
              onClick={() => move(option.key)}
            >
              <span aria-hidden="true" className="suitTileMark">
                {suits[suit]}
              </span>
              <span>{suitNames[suit]}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
