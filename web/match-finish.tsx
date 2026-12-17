import { ArrowDown, ArrowUp, ChevronRight, RotateCcw } from "lucide-react";
import { useRef, useState } from "react";
import type { ReactNode, Ref } from "react";
import { rewards, type Outcome } from "../shared/account.ts";
import { catalog } from "../shared/games.ts";
import type { Snapshot } from "../shared/games.ts";
import { resultLabels } from "./table-scenes.tsx";

const labels: Record<Outcome, string> = {
  win: "이겼어요",
  draw: "무승부",
  loss: "졌어요",
};

function EngravedSeal({ outcome }: { outcome?: Outcome }) {
  return (
    <svg
      className="finishSeal"
      viewBox="0 0 150 150"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="75" cy="75" r="64" />
      <circle cx="75" cy="75" r="58" strokeDasharray="1 4" />
      <path d="M75 13v17m0 90v17m-62-62h17m90 0h17M31 31l8 8m72 72 8 8m0-88-8 8m-72 72-8 8" />
      {outcome === "win" ? (
        <path
          className="finishStamp"
          d="m48 59 14 4 13-17 13 17 14-4-7 34H55zM56 99h38M75 76v11m-6-6h12"
        />
      ) : outcome === "loss" ? (
        <path
          className="finishStamp"
          d="M75 46a29 29 0 1 0 29 29 24 24 0 0 1-29-29Zm18 7v14m-7-7h14M60 98l22-22"
        />
      ) : (
        <path
          className="finishStamp"
          d="M48 67h54M48 82h54m-42 16h30M60 51h30"
        />
      )}
    </svg>
  );
}

export function MatchFinish({
  s,
  board,
  headingRef,
  fresh,
  mine,
  solo,
  locked,
  replayDisabled,
  next,
  start,
  cancel,
}: {
  s: Snapshot;
  board: string;
  headingRef: Ref<HTMLElement>;
  fresh: boolean;
  mine: boolean;
  solo: boolean;
  locked: boolean;
  replayDisabled: boolean;
  next: ReactNode;
  start: () => void;
  cancel: () => void;
}) {
  const t = s.table!;
  const [showBoard, toggleBoard] = useState(false);
  const review = useRef<HTMLButtonElement>(null);
  const jump = (open: boolean) => {
    toggleBoard(open);
    window.requestAnimationFrame(() => {
      const target = open ? document.getElementById(board) : review.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "start" });
    });
  };
  return (
    <section
      className="winner matchFinish"
      ref={headingRef}
      data-outcome={t.outcome}
      data-fresh={fresh && !showBoard}
      data-review={showBoard}
      aria-label="게임 결과"
    >
      {showBoard ? (
        <>
          <b>{t.outcome ? labels[t.outcome] : "게임 종료"}</b>
          <button
            type="button"
            className="finishLink"
            onClick={() => jump(false)}
          >
            <ArrowUp size={16} /> 결과 자세히 보기
          </button>
        </>
      ) : (
        <>
          <div className="finishHeadline">
            <EngravedSeal outcome={t.outcome} />
            <div className="finishVerdict" role="status" aria-atomic="true">
              <small>{catalog[s.game].name} · 게임 종료</small>
              <h2>{t.outcome ? labels[t.outcome] : "게임 종료"}</h2>
              <p>{t.result}</p>
            </div>
          </div>
          <div className="finishTally">
            <h3>{resultLabels[s.game]}</h3>
            <ul aria-label="참가자 최종 기록">
              {s.players.map((player, i) => (
                <li key={i} data-you={i === s.me || undefined}>
                  <span>
                    <strong>{player.name}</strong>
                    {i === s.me && <small>나</small>}
                  </span>
                  <b>{t.stats[i].value}</b>
                </li>
              ))}
            </ul>
            {s.record && (
              <p className="finishRecord matchRecord" role="status">
                {s.record.saved
                  ? "전적에 저장했어요 · +" + rewards[s.record.outcome] + " XP"
                  : "아직 전적을 저장하지 못했어요. 다시 시도하고 있어요."}
              </p>
            )}
          </div>
          <div className="finishActions">
            <div>
              {mine ? (
                <button
                  type="button"
                  className="finishPrimary"
                  disabled={replayDisabled}
                  onClick={start}
                >
                  <RotateCcw size={17} /> 다시 하기
                </button>
              ) : (
                next
              )}
              {mine && !solo && (
                <button
                  type="button"
                  className="finishLink"
                  disabled={locked}
                  onClick={cancel}
                >
                  대기실로 <ChevronRight size={15} />
                </button>
              )}
            </div>
            <button
              ref={review}
              type="button"
              className="finishLink"
              aria-controls={board}
              onClick={() => jump(true)}
            >
              마지막 판 보기 <ArrowDown size={16} />
            </button>
          </div>
        </>
      )}
    </section>
  );
}
