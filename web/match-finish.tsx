import { ArrowRight, Eye } from "lucide-react";
import type { ReactNode } from "react";
import { outcomeLabels, rewards, type Outcome } from "../shared/account.ts";
import {
  cardName,
  ranks,
  suits,
  type Snapshot,
  type StudVerdict,
} from "../shared/games.ts";
import { resultLabels } from "./table-scenes.tsx";
import { RankFinishProgress } from "./rank-finish.tsx";
import { OutcomeDialog } from "./outcome-dialog.tsx";
import finishLaurel from "./media/finish/finish-laurel.webp";

const labels: Record<Outcome, string> = {
  win: "승리",
  draw: "무승부",
  loss: "패배",
};
const finishOrder: Record<Outcome, number> = { win: 0, draw: 1, loss: 2 };

function StudReason({
  verdict,
  players,
}: {
  verdict: StudVerdict;
  players: Snapshot["players"];
}) {
  if (verdict.kind === "uncontested")
    return (
      <div className="studReason">
        <h3>폴드로 승부 결정</h3>
        <p>마지막까지 남은 플레이어가 팟을 가져갔어요. 패는 공개하지 않아요.</p>
      </div>
    );
  const { decision } = verdict;
  if (decision.kind === "tie")
    return (
      <div className="studReason">
        <h3>공동 1위</h3>
        <p>
          가장 강한 다섯 장의 족보와 숫자가 모두 같아요. 무늬는 순위를 가르지
          않아요.
        </p>
      </div>
    );
  return (
    <div className="studReason">
      <h3>
        {decision.shared ? decision.shared + " 동률 · " : ""}
        {decision.title}
        {decision.title === "족보 순위" ? "" : " 비교"}
      </h3>
      <p className="studCompare">
        <span>
          <strong>{decision.first.value}</strong>{" "}
          {players[decision.first.seat].name}
        </span>
        <span aria-label="높음" className="studCompareSign">
          {" "}
          &gt;{" "}
        </span>
        <span>
          <strong>{decision.second.value}</strong>{" "}
          {players[decision.second.seat].name}
        </span>
      </p>
    </div>
  );
}

function StudCards({ cards, name }: { cards: number[]; name: string }) {
  return (
    <span
      className="studBestFive"
      role="group"
      aria-label={name + "의 베스트 5"}
    >
      {cards.map((c) => {
        const suit = Math.floor(c / 13);
        return (
          <span
            className="studIndexCard"
            data-red={suit === 1 || suit === 2 || undefined}
            key={c}
            role="img"
            aria-label={cardName(c)}
          >
            <b aria-hidden="true">{ranks[c % 13]}</b>
            <i aria-hidden="true">{suits[suit]}</i>
          </span>
        );
      })}
    </span>
  );
}

export function MatchFinish({
  s,
  board,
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
  const blackjack = s.game === "blackjack";
  const stud = t.stud?.verdict;
  const seats = s.players
    .map((player, i) => ({
      player,
      i,
      outcome: t.finalOutcomes?.[i],
      score: t.stats[i].value,
      best:
        stud?.kind === "showdown"
          ? stud.hands.find((h) => h.seat === i)?.cards
          : undefined,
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
  const scoreLabel = stud ? "최종 칩" : resultLabels[s.game];
  return (
    <OutcomeDialog snapshot={s} solo={solo} board={board} label="게임 결과">
      {(close) => (
        <section
          className="winner matchFinish"
          data-outcome={t.outcome}
          data-fresh={fresh}
          data-game={s.game}
          aria-label="게임 결과"
        >
          <div className="finishVerdict" role="status" aria-atomic="true">
            {t.outcome === "win" && (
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
                <span className="finishPersonal">
                  내 결과: {labels[t.outcome]}
                </span>
              )}
            </div>
          </div>
          {stud && <StudReason verdict={stud} players={s.players} />}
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
              ) : (
                <p>
                  {s.players[s.host]?.online
                    ? "다음 판은 방장이 시작해요."
                    : "방장 복귀 대기 중"}
                </p>
              ))}
          </div>
          <div className="finishTally">
            <h3>
              {scoreLabel}
              {stud?.kind === "showdown" && " · 베스트 5"}
            </h3>
            <ul aria-label="참가자 최종 기록">
              {seats.map(({ player, i, outcome, score, best }) => (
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
                  {best && <StudCards cards={best} name={player.name} />}
                </li>
              ))}
            </ul>
          </div>
          <div className="finishTools">
            {!s.rank && !s.rankResult && s.record && (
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
            {mine && !solo && (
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
              className="finishLink"
              onClick={() => close(true)}
            >
              마지막 판 보기 <Eye size={16} aria-hidden="true" />
            </button>
          </div>
          {s.rankResult && (
            <RankFinishProgress
              key={s.rankResult.matchId}
              result={s.rankResult}
              fresh={rankFresh === true}
              openAwards={openAwards}
              rivalName={rivalName}
            />
          )}
          {!s.rankResult && s.rank && !s.rank.settling && (
            <p className="rankPending" role="status">
              {s.rank.matchId
                ? s.rank.reason
                : "연습 경기 · 랭크와 계정 보상에는 반영되지 않아요."}
            </p>
          )}
          {!s.rankResult && s.rank?.settling && !rankedReplay && (
            <p className="rankPending" role="status">
              경기 기록을 확정하고 있어요…
            </p>
          )}
        </section>
      )}
    </OutcomeDialog>
  );
}
