import { useEffect, useRef } from "react";
import { suits, type Move } from "../shared/games.ts";
import "./suit-picker.css";

export const suitNames = ["클로버", "다이아몬드", "하트", "스페이드"] as const;
export function SuitPicker({
  moves,
  locked,
  move,
}: {
  moves: readonly Move[];
  locked: boolean;
  move: (key: string) => void;
}) {
  const first = useRef<HTMLButtonElement>(null);
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (locked) return;
    const id = window.requestAnimationFrame(() => {
      const button = first.current,
        control = row.current;
      if (!button || !control || document.querySelector("dialog[open]")) return;
      const v = window.visualViewport;
      const bounds = control.getBoundingClientRect();
      const top = v?.offsetTop ?? 0;
      const bottom = top + (v?.height ?? window.innerHeight);
      button.focus({ preventScroll: true });
      if (bounds.top < top + 8 || bounds.bottom > bottom - 8)
        control.scrollIntoView({
          block: "nearest",
          inline: "nearest",
          behavior: "instant",
        });
    });
    return () => window.cancelAnimationFrame(id);
  }, [locked]);

  return (
    <div
      ref={row}
      className="suitPicker"
      role="group"
      aria-label="다음에 낼 카드 무늬"
    >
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
