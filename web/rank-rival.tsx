import { useState } from "react";
import { catalog, type Id } from "../shared/games.ts";
import type {
  RankDivision,
  RankMode,
  RankRivalProfile,
} from "../shared/rank.ts";
import {
  divisions,
  matchMode,
  outcomeText,
  pairText,
  RankBadgeLine,
  RankLoad,
  RankModal,
  RankTabs,
  RecentPairs,
  VersusCounts,
} from "./rank-elements.tsx";
import {
  date,
  number,
  rankQuery,
  seasonLabel,
  useRankRead,
} from "./rank-read.ts";

type Mode = "head" | "friend" | "history";
function RivalHistory({ data }: { data: RankRivalProfile }) {
  if (!data.recent.length)
    return <p className="rankEmpty">이 조건으로 함께한 경기가 없어요.</p>;
  return (
    <ol className="rankHistory" aria-label="함께한 경기">
      {data.recent.map((match) => (
        <li key={match.matchId} data-outcome={match.pair}>
          <span>
            <strong>{catalog[match.game].name}</strong>
            <small>
              {date.format(match.endedAt)} · {matchMode[match.mode]} ·{" "}
              {match.seats}명
            </small>
          </span>
          <b>{pairText[match.pair]}</b>
          <span>
            {match.rank === null
              ? match.forfeit
                ? "기권"
                : outcomeText[match.outcome]
              : match.rank + "위"}
          </span>
        </li>
      ))}
    </ol>
  );
}

export default function RankRival({
  username,
  displayName,
  viewerName,
  game,
  division,
  seasonId,
  mode,
  close,
}: {
  username: string;
  displayName: string;
  viewerName: string;
  game: Id;
  division: RankDivision;
  seasonId: string;
  mode: RankMode;
  close: () => void;
}) {
  const [tab, select] = useState<Mode>("head");
  const { state, retry } = useRankRead<RankRivalProfile>(
    "/api/rank/rivals/" +
      encodeURIComponent(username) +
      "?" +
      rankQuery({ game, division, mode, seasonId }),
  );
  const data = state.phase === "ready" ? state.data : undefined;
  const opponent = displayName || username;
  const main = data?.versus;
  const compare = main
    ? { own: main.win, other: main.loss, draws: main.draw }
    : undefined;
  const profile = !!(
    data?.badge ||
    data?.title ||
    data?.level !== undefined ||
    data?.soloWins !== undefined
  );
  const name = data?.username ?? username;
  const scoreSum = (compare?.own ?? 0) + (compare?.other ?? 0);
  return (
    <RankModal
      heading={opponent + " 님과의 전적"}
      kicker={
        catalog[game].name +
        " · " +
        matchMode[mode] +
        " · " +
        divisions[division]
      }
      close={close}
      extraClass="rankRival"
    >
      {!data ? (
        <RankLoad
          loading={state.phase === "loading"}
          blocked={
            state.phase === "error" && [401, 403, 404].includes(state.status)
          }
          retry={retry}
        />
      ) : (
        <>
          <div className="rankRivalIdentity">
            {data.badge && <RankBadgeLine badge={data.badge} showRp />}
            <span className="rankUserName">
              @{name}
              {data.level !== undefined && " · Lv. " + data.level}
              {data.title && " · " + data.title.title}
            </span>
          </div>
          <RankTabs<Mode>
            selected={tab}
            change={select}
            tabs={[
              ["head", "우리 전적"],
              ["friend", "친구의 기록"],
              ["history", "함께한 경기"],
            ]}
            label="친구 전적 종류"
          >
            {tab === "head" && main && compare ? (
              <>
                <header className="rankCompareMeta">
                  <strong>
                    {seasonLabel(data.filter.seasonId)} · {matchMode[mode]}
                  </strong>
                  <VersusCounts versus={main} />
                </header>
                {main.comparable ? (
                  <>
                    <div
                      className="rankFaceoff"
                      aria-label={
                        compare.own +
                        "승 " +
                        compare.draws +
                        "무 " +
                        compare.other +
                        "패"
                      }
                    >
                      <span title={viewerName}>
                        {viewerName} <small>나</small>
                      </span>
                      <b data-side="viewer">{number.format(compare.own)}</b>
                      <i aria-hidden="true">:</i>
                      <b data-side="rival">{number.format(compare.other)}</b>
                      <span title={opponent}>{opponent}</span>
                    </div>
                    <div className="rankSplitMeter" aria-hidden="true">
                      <i
                        style={{
                          flex: scoreSum ? Math.max(1, compare.own) : 1,
                        }}
                      />
                      <i
                        style={{
                          flex: scoreSum ? Math.max(1, compare.other) : 1,
                        }}
                      />
                    </div>
                    <p className="rankDraws">
                      {number.format(compare.draws)}무
                    </p>
                  </>
                ) : (
                  <p className="rankEmpty">
                    {main.team
                      ? "같은 편이었던 경기는 맞대결에 넣지 않아요."
                      : main.together
                        ? "누가 앞섰는지 확인할 수 있었던 경기가 없어요."
                        : "아직 함께한 경기가 없어요."}
                  </p>
                )}
                <RecentPairs pairs={main.recent} />
                <div className="rankStory">
                  {data.story && (
                    <p>
                      <strong>{data.story}</strong>
                    </p>
                  )}
                  {!!main.unknown && (
                    <p>
                      두 사람의 순위를 비교할 수 없었던 {main.unknown}판은
                      승·무·패에서 제외했어요.
                    </p>
                  )}
                  {!!main.team && (
                    <p>같은 편으로 {main.team}판을 함께했어요.</p>
                  )}
                </div>
              </>
            ) : tab === "friend" ? (
              profile ? (
                <dl className="rankFacts">
                  {data.badge && (
                    <div>
                      <dt>현재 등급</dt>
                      <dd>{data.badge.label}</dd>
                    </div>
                  )}
                  {data.badge?.highest && (
                    <div>
                      <dt>시즌 최고</dt>
                      <dd>{data.badge.highest}</dd>
                    </div>
                  )}
                  {data.soloWins !== undefined && (
                    <div>
                      <dt>단독 우승</dt>
                      <dd>{number.format(data.soloWins)}회</dd>
                    </div>
                  )}
                  {data.title && (
                    <div>
                      <dt>대표 칭호</dt>
                      <dd>{data.title.title}</dd>
                    </div>
                  )}
                </dl>
              ) : (
                <p className="rankEmpty">
                  친구가 개인 기록을 공개하지 않았어요. 함께한 경기는 볼 수
                  있어요.
                </p>
              )
            ) : tab === "history" ? (
              <RivalHistory data={data} />
            ) : null}
          </RankTabs>
        </>
      )}
    </RankModal>
  );
}
