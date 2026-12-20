import { useEffect, useRef } from "react";
import type { Snapshot, Table } from "../shared/games.ts";
import { Card } from "./cards-art.tsx";
import { containDialogTab } from "./dialog-keyboard.ts";
import "./stud-hand-result.css";

export function StudHandResult({
  s,
  t,
  move,
  locked,
}: {
  s: Snapshot;
  t: Table;
  move: (key: string) => void;
  locked: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const next = t.moves.find((m) => m.key.startsWith("studNext:"));
  useEffect(() => {
    const show = () => {
      if (
        ref.current &&
        !ref.current.open &&
        !document.querySelector("dialog[open]")
      )
        ref.current.showModal();
    };
    show();
    if (ref.current?.open) return;
    const obs = new MutationObserver(() => {
      show();
      if (ref.current?.open) obs.disconnect();
    });
    obs.observe(document.body, {
      attributes: true,
      subtree: true,
      attributeFilter: ["open"],
    });
    return () => obs.disconnect();
  }, []);
  const v = t.stud!.verdict;
  return (
    <>
      <button
        ref={opener}
        className="studHandReview"
        onClick={() => ref.current?.showModal()}
      >
        핸드 결과 보기
      </button>
      <dialog
        ref={ref}
        className="studHandResult"
        aria-labelledby="stud-hand-title"
        onKeyDown={containDialogTab}
        onClose={() => opener.current?.focus({ preventScroll: true })}
      >
        <header>
          <span>HAND {t.stud!.handNumber}</span>
          <button
            aria-label="핸드 결과 닫기"
            onClick={() => ref.current?.close()}
          >
            닫기
          </button>
        </header>
        <h2 id="stud-hand-title">칩 정산</h2>
        <p>
          {v?.kind === "uncontested"
            ? "상대가 모두 폴드했어요. 비공개 패는 공개하지 않아요."
            : "각 팟은 참여 금액별로 나누어 정산해요."}{" "}
          게임은 계속됩니다.
        </p>
        <ol>
          {t.stats.map((st, i) => (
            <li key={i} data-you={i === s.me}>
              <div>
                <strong>
                  {st.name}
                  {i === s.me ? " · 나" : ""}
                </strong>
                <b>받은 칩 {t.stud!.payouts?.[i] ?? 0}</b>
              </div>
              <span>{st.value}</span>
              {v?.kind === "showdown" && v.hands.find((h) => h.seat === i) && (
                <div
                  className="studHandFive"
                  aria-label={st.name + " 베스트 5"}
                >
                  {v.hands
                    .find((h) => h.seat === i)!
                    .cards.map((c) => (
                      <Card key={c} c={c} />
                    ))}
                </div>
              )}
            </li>
          ))}
        </ol>
        <footer>
          {next ? (
            <button
              className="primary"
              disabled={locked}
              onClick={() => move(next.key)}
            >
              다음 핸드
            </button>
          ) : (
            <span>{s.players[t.turn]?.name}님이 다음 핸드를 시작해요.</span>
          )}
          <small>
            칩이 남은 마지막 한 명이 최종 우승 · 5핸드마다 앤티 상승
          </small>
        </footer>
      </dialog>
    </>
  );
}
