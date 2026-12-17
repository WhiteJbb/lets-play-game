import { ArrowDown, ArrowRight, ArrowUp } from "lucide-react";
import { useRef, useState } from "react";
import type { ReactNode, Ref } from "react";
import { outcomeLabels, rewards, type Outcome } from "../shared/account.ts";
import type { Snapshot } from "../shared/games.ts";
import { resultLabels } from "./table-scenes.tsx";
import { RankFinishProgress } from "./rank-finish.tsx";
import finishLaurel from "./media/finish/finish-laurel.webp";

const labels: Record<Outcome, string> = {
  win: "승리",
  draw: "무승부",
  loss: "패배",
};
const finishOrder: Record<Outcome, number> = { win: 0, draw: 1, loss: 2 };

export function MatchFinish({
  s,
  board,
  headingRef,
  fresh,
  rankFresh,
  rankedReplay,
  rivalName,
  openAwards,
  mine,
  solo,
  locked,
  replayDisabled,
  start,
  cancel,
}: {
  s: Snapshot;
  board: string;
  headingRef: Ref<HTMLElement>;
  fresh: boolean;
  rankFresh?: boolean;
  rankedReplay?: ReactNode;
  rivalName?: string;
  openAwards?: (anchor: HTMLButtonElement) => void;
  mine: boolean;
  solo: boolean;
  locked: boolean;
  replayDisabled: boolean;
  start: () => void;
  cancel: () => void;
}) {
  const t = s.table!;
  const [showBoard, toggleBoard] = useState(false);
  const review = useRef<HTMLButtonElement>(null);
  const blackjack = s.game === "blackjack";
  const seats = s.players
    .map((player, i) => ({
      player,
      i,
      outcome: t.finalOutcomes?.[i],
      score: t.stats[i].value,
    }))
    .sort(
      (a, b) =>
        (a.outcome ? finishOrder[a.outcome] : 3) -
          (b.outcome ? finishOrder[b.outcome] : 3) || a.i - b.i,
    );
  const statement =
    t.result
      ?.replace(/공동 1위 · 무승부!(?=\s|$)/gu, "공동 1위")
      .replace(/(승리|무승부|완주시켰어요)!(?=\s|$)/gu, "$1") ?? "게임 결과";
  const jump = (open: boolean) => {
    toggleBoard(open);
    window.requestAnimationFrame(() => {
      const target = open ? document.getElementById(board) : review.current;
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "start" });
    });
  };
  const scoreLabel = resultLabels[s.game];
  return (
    <section
      className="winner matchFinish"
      ref={headingRef}
      data-outcome={t.outcome}
      data-fresh={fresh && !showBoard}
      data-review={showBoard}
      data-game={s.game}
      aria-label="게임 결과"
    >
      <div className="finishVerdict" role="status" aria-atomic="true">
        {t.outcome === "win" && !showBoard && (
          <img
            className="finishLaurel"
            src={finishLaurel}
            width={52}
            height={52}
            alt=""
          />
        )}
        <div className="finishTitle">
          <h2>{statement}</h2>
          {t.outcome && (
            <span className="finishPersonal">내 결과: {labels[t.outcome]}</span>
          )}
        </div>
      </div>
      <div className="finishNext">
        {rankedReplay ??
          (mine ? (
            <button
              type="button"
              className="finishPrimary"
              disabled={replayDisabled}
              onClick={start}
              onKeyDown={(event) => {
                if (
                  event.repeat &&
                  (event.key === "Enter" || event.key === " ")
                )
                  event.preventDefault();
              }}
            >
              {blackjack ? "다음 판" : "다시 하기"}
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          ) : !showBoard ? (
            <p>
              {s.players[s.host]?.online
                ? "다음 판은 방장이 시작해요."
                : "방장 복귀 대기 중"}
            </p>
          ) : null)}
      </div>
      {!showBoard && (
        <div className="finishTally">
          <h3>{scoreLabel}</h3>
          <ul aria-label="참가자 최종 기록">
            {seats.map(({ player, i, outcome, score }) => (
              <li
                key={i}
                data-you={i === s.me || undefined}
                data-seat-outcome={outcome}
              >
                <span className="finishPlayer">
                  {outcome && (
                    <abbr className="finishMark" title={labels[outcome]}>
                      {outcomeLabels[outcome]}
                    </abbr>
                  )}
                  <strong>{player.name}</strong>
                  {i === s.me && <small>나</small>}
                </span>
                <b className="finishScore">{score}</b>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="finishTools">
        {!showBoard && !s.rank && !s.rankResult && s.record && (
          <p
            className="finishRecord matchRecord"
            role="status"
            data-saved={s.record.saved}
          >
            {s.record.saved
              ? "+" + rewards[s.record.outcome] + " XP"
              : "전적 저장 중 · 다시 시도하고 있어요."}
          </p>
        )}
        {mine && !solo && !showBoard && (
          <button
            type="button"
            className="finishLink"
            disabled={locked}
            onClick={cancel}
          >
            대기실로
          </button>
        )}
        <button
          type="button"
          ref={review}
          className="finishLink"
          aria-controls={board}
          onClick={() => jump(!showBoard)}
        >
          {showBoard ? "결과 자세히 보기" : "마지막 판 보기"}
          {showBoard ? (
            <ArrowUp size={14} aria-hidden="true" />
          ) : (
            <ArrowDown size={14} aria-hidden="true" />
          )}
        </button>
      </div>
      {s.rankResult && (
        <RankFinishProgress
          key={s.rankResult.matchId}
          result={s.rankResult}
          fresh={rankFresh === true}
          openAwards={openAwards}
          hidden={showBoard}
          rivalName={rivalName}
        />
      )}
      {!showBoard && !s.rankResult && s.rank && !s.rank.settling && (
        <p className="rankPending" role="status">
          {s.rank.matchId
            ? s.rank.reason
            : "연습 경기 · 랭크와 계정 보상에는 반영되지 않아요."}
        </p>
      )}
      {!showBoard && !s.rankResult && s.rank?.settling && !rankedReplay && (
        <p className="rankPending" role="status">
          경기 기록을 확정하고 있어요…
        </p>
      )}
    </section>
  );
}
