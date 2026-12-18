import { RP_SCALE_HELP } from "../shared/rank-scale.ts";
import { useEffect, useRef, useState, type Ref } from "react";
import { ArrowRight, Check } from "lucide-react";
import type { Snapshot } from "../shared/games.ts";
import type { RankPersonalResult } from "../shared/rank.ts";
import { TierPin } from "./tier-pin.tsx";
import { matchMode, outcomeText, VersusCounts } from "./rank-elements.tsx";
import { date, number, rpText, signedRp } from "./rank-read.ts";
import { outcomeSeen, markOutcomeSeen } from "./outcome-dialog.tsx";

const cycle = 850;
const countTime = 350;

function useReveal(fresh: boolean) {
  const [elapsed, setElapsed] = useState(() =>
    fresh &&
    !document.hidden &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : cycle,
  );
  const skipClock = useRef(() => setElapsed(cycle));
  const started = useRef(elapsed < cycle);
  useEffect(() => {
    if (!started.current) return;
    const start = performance.now();
    let frame = 0;
    let stopped = false;
    const finish = () => {
      stopped = true;
      cancelAnimationFrame(frame);
      setElapsed(cycle);
    };
    skipClock.current = finish;
    const paint = (now: number) => {
      if (stopped) return;
      const current = Math.min(cycle, now - start);
      setElapsed(current);
      if (current < cycle) frame = requestAnimationFrame(paint);
    };
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const changed = () => {
      if (preference.matches || document.hidden) finish();
    };
    preference.addEventListener("change", changed);
    document.addEventListener("visibilitychange", changed);
    frame = requestAnimationFrame(paint);
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      preference.removeEventListener("change", changed);
      document.removeEventListener("visibilitychange", changed);
    };
    // A receipt is mounted per match; it never restarts on reconnect or re-render.
  }, []);
  return { elapsed, skip: () => skipClock.current() };
}

function Details({
  result,
  focus,
}: {
  result: RankPersonalResult;
  focus: Ref<HTMLElement>;
}) {
  return (
    <details className="rankResultDetails">
      <summary ref={focus}>상세 결과</summary>
      <dl className="rankFacts">
        <div>
          <dt>확정 시각</dt>
          <dd>{date.format(result.endedAt)}</dd>
        </div>
        <div>
          <dt>참가 인원</dt>
          <dd>{result.seats}명</dd>
        </div>
        <div>
          <dt>내 결과</dt>
          <dd>
            {result.sharedWin ? "공동 우승" : outcomeText[result.outcome]}
            {result.rank !== null && " · " + result.rank + "위"}
          </dd>
        </div>
      </dl>
      {result.achievements.length > 1 && (
        <ul className="rankEarnedExtras" aria-label="추가 획득 칭호">
          {result.achievements.slice(1).map((award) => (
            <li key={award.id}>{award.title}</li>
          ))}
        </ul>
      )}
    </details>
  );
}

export function RankFinishProgress({
  result,
  fresh,
  openAwards,
  hidden,
  rivalName,
}: {
  result: RankPersonalResult;
  fresh: boolean;
  openAwards?: (opener: HTMLButtonElement) => void;
  hidden?: boolean;
  rivalName?: string;
}) {
  const animationKey = "rank-motion:" + result.matchId;
  const [canAnimate] = useState(() => fresh && !outcomeSeen(animationKey));
  useEffect(() => {
    markOutcomeSeen(animationKey);
  }, [animationKey]);
  const { elapsed, skip } = useReveal(canAnimate);
  const details = useRef<HTMLElement>(null);
  const { before, after } = result;
  const beforeRp =
    before && before.placed >= before.placementGoal ? before.rp : undefined;
  const afterRp =
    after && after.placed >= after.placementGoal ? after.rp : undefined;
  const showChange =
    beforeRp !== undefined &&
    afterRp !== undefined &&
    result.delta !== undefined;
  const gain = showChange && (result.delta ?? 0) > 0;
  const promote = gain && before?.label !== after?.label;
  const newPlacement =
    before?.tier === "unplaced" && !!after && after.tier !== "unplaced";
  const score = showChange
    ? Math.round(
        beforeRp + (afterRp - beforeRp) * Math.min(1, elapsed / countTime),
      )
    : afterRp;
  const stage =
    elapsed < countTime ? "points" : elapsed < cycle ? "tier" : "final";
  const badge = stage === "points" && before ? before : after;
  const needs =
    afterRp !== undefined && result.nextRp !== undefined
      ? Math.max(0, result.nextRp - afterRp)
      : undefined;
  const earned = result.achievements[0];
  const story = result.rival?.story;
  const announce = [
    result.sharedWin ? "공동 우승" : outcomeText[result.outcome],
    result.rank !== null ? result.rank + "위" : "",
    after?.label,
    afterRp !== undefined ? rpText(afterRp) : "",
    showChange ? signedRp(result.delta!) + " RP" : "",
    result.xp ? "+" + result.xp + " XP" : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <section
      className="rankFinishReceipt"
      aria-label="내 전적 결과"
      hidden={hidden}
      data-rank-reveal={stage}
      data-rank-promoted={promote || newPlacement || undefined}
      onClick={() => {
        if (stage !== "final") skip();
      }}
    >
      <span className="rankAssistOnly" role="status">
        {announce}
      </span>
      <header className="rankReceiptHead">
        <span>
          {matchMode[result.mode]} · {result.seats}명
        </span>
        {stage !== "final" && (
          <button
            type="button"
            className="rankSkip"
            aria-label="승급 연출 건너뛰기"
            onClick={() => {
              skip();
              requestAnimationFrame(() =>
                details.current?.focus({ preventScroll: true }),
              );
            }}
          >
            건너뛰기
          </button>
        )}
      </header>
      <div className="rankReceiptMain">
        {badge && (
          <TierPin
            key={badge.tier}
            tier={badge.tier}
            className="rankReceiptPin"
          />
        )}
        <div>
          <p className="rankReceiptTitle">
            {newPlacement && stage !== "points"
              ? "배치 완료 · " + after?.label
              : promote && stage !== "points"
                ? after?.label + " 승급"
                : (badge?.label ??
                  (result.mode === "normal" ? "일반전 기록" : "랭크전 기록"))}
          </p>
          <div className="rankRpMove" aria-hidden="true" title={RP_SCALE_HELP}>
            {showChange && beforeRp !== undefined && score !== undefined ? (
              <>
                {before && <small>{before.label}</small>}
                <span>{number.format(beforeRp)}</span>
                <ArrowRight size={17} aria-hidden="true" />
                <strong>{rpText(score)}</strong>
                <b data-change={Math.sign(result.delta!)}>
                  {signedRp(result.delta!)} RP
                </b>
              </>
            ) : score !== undefined ? (
              <strong>{rpText(score)}</strong>
            ) : null}
            {!!result.xp && <b className="rankExperience">+{result.xp} XP</b>}
          </div>
          {needs !== undefined && stage !== "points" && (
            <p className="rankMuted">다음 등급까지 {rpText(needs)}</p>
          )}
        </div>
      </div>
      {showChange && stage !== "final" && (
        <div className="rankResultLine" aria-hidden="true">
          <i
            style={{ width: Math.min(100, (elapsed / countTime) * 100) + "%" }}
          />
        </div>
      )}
      {stage === "final" && (
        <>
          {(result.rival || earned) && (
            <div className="rankOutcomeAwards">
              {result.rival && (
                <article>
                  <small>이번 시즌 맞대결</small>
                  <strong>
                    {rivalName ?? result.rival.username} 님과{" "}
                    {result.rival.after.win}승 {result.rival.after.loss}패
                    {result.rival.after.draw
                      ? " · " + result.rival.after.draw + "무"
                      : ""}
                  </strong>
                  <VersusCounts versus={result.rival.after} />
                  {story && <p>{story}</p>}
                </article>
              )}
              {earned && (
                <article>
                  <small>새 칭호</small>
                  <strong>{earned.title}</strong>
                  {openAwards && (
                    <button
                      type="button"
                      className="rankSecondary"
                      onClick={(event) => openAwards(event.currentTarget)}
                    >
                      칭호 장착
                    </button>
                  )}
                </article>
              )}
            </div>
          )}
          <Details result={result} focus={details} />
        </>
      )}
    </section>
  );
}

export type RankReplayProps = {
  snapshot: Snapshot;
  locked: boolean;
  startAllowed: boolean;
  onReady: (ready: boolean) => void;
  onStart: () => void;
};
export function RankReplay({
  snapshot,
  locked,
  startAllowed,
  onReady,
  onStart,
}: RankReplayProps) {
  const room = snapshot.rank;
  if (!room || room.mode !== "ranked") return null;
  const own = room.ready[snapshot.me] === true;
  const host = snapshot.me === snapshot.host;
  const agreed = snapshot.players.filter(
    (_player, seat) => room.ready[seat],
  ).length;
  const pending = snapshot.players
    .filter((_player, seat) => !room.ready[seat])
    .map(({ name }) => name);
  const complete = pending.length === 0 && agreed > 0;
  return (
    <div className="rankReplay">
      <p className="rankReplayCount" role="status">
        랭크 동의 {agreed}/{snapshot.players.length}
        {!!pending.length && <small>대기: {pending.join(", ")}</small>}
      </p>
      {room.settling && (
        <p className="rankMuted">경기 기록을 확정하고 있어요…</p>
      )}
      {!room.eligible && room.reason && (
        <p className="rankMuted">{room.reason}</p>
      )}
      {own && host && complete ? (
        <button
          className="finishPrimary rankPrimary"
          type="button"
          disabled={!startAllowed}
          onClick={onStart}
        >
          랭크 시작 <ArrowRight size={17} aria-hidden="true" />
        </button>
      ) : (
        <button
          className={own ? "rankSecondary" : "finishPrimary rankPrimary"}
          type="button"
          disabled={locked || !!room.settling || (!own && !room.eligible)}
          onClick={() => onReady(!own)}
          onKeyDown={(event) => {
            if (event.repeat && (event.key === "Enter" || event.key === " "))
              event.preventDefault();
          }}
        >
          {own ? "동의 취소" : "랭크 한 판 더"}
          {own ? (
            <Check size={16} aria-hidden="true" />
          ) : (
            <ArrowRight size={16} aria-hidden="true" />
          )}
        </button>
      )}
      {own && host && complete && (
        <button
          className="rankSecondary"
          type="button"
          disabled={locked}
          onClick={() => onReady(false)}
        >
          동의 취소
        </button>
      )}
    </div>
  );
}

export function RankCampaignFinish({
  snapshot,
  fresh,
  openAwards,
  back,
  rivalName,
  ...replay
}: Omit<RankReplayProps, "snapshot"> & {
  snapshot: Snapshot;
  fresh: boolean;
  openAwards?: (opener: HTMLButtonElement) => void;
  back?: () => void;
  rivalName?: string;
}) {
  return (
    <section className="rankCampaignFinish" aria-label="내 경기 기록">
      {snapshot.rankResult ? (
        <RankFinishProgress
          key={snapshot.rankResult.matchId}
          result={snapshot.rankResult}
          fresh={fresh}
          openAwards={openAwards}
          rivalName={rivalName}
        />
      ) : (
        snapshot.rank?.settling && (
          <p role="status" className="rankMuted">
            경기 기록을 확정하고 있어요…
          </p>
        )
      )}
      {snapshot.rank?.mode === "ranked" && (
        <div className="rankCampaignReplay">
          <RankReplay snapshot={snapshot} {...replay} />
          {back && (
            <button
              type="button"
              className="rankSecondary"
              disabled={replay.locked}
              onClick={back}
            >
              대기실로
            </button>
          )}
        </div>
      )}
    </section>
  );
}
