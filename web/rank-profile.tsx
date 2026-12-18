import { TableSelect } from "./table-select.tsx";
import { achievementCatalog } from "../shared/rank-achievements.ts";
import { RankGuide } from "./rank-guide.tsx";
import { useState } from "react";
import {
  Award,
  Check,
  LockKeyhole,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { xpTotal } from "../shared/account.ts";
import type { Profile } from "../shared/account.ts";
import { catalog, ids, playerCounts, type Id } from "../shared/games.ts";
import type {
  RankFilter,
  RankHistory,
  RankPersonalResult,
  RankPreferences,
  RankProfile,
  RankStanding,
  RankStatistics,
} from "../shared/rank.ts";
import {
  RankBadgeLine,
  RankLoad,
  RankTabs,
  divisions,
  matchMode,
  outcomeText,
} from "./rank-elements.tsx";
import {
  date,
  number,
  rankQuery,
  rpText,
  seasonLabel,
  signedRp,
  useRankRead,
  type RankQuery,
} from "./rank-read.ts";

type Tab = "games" | "standing" | "awards";
const pages = [
  ["games", "게임별 기록"],
  ["standing", "친구 순위"],
  ["awards", "칭호와 업적"],
] as const;
const initial: RankQuery = { division: "solo", mode: "all", page: 0 };
const formatPercent = new Intl.NumberFormat("ko-KR", {
  style: "percent",
  maximumFractionDigits: 1,
});
const formattedRank = new Intl.NumberFormat("ko-KR", {
  maximumFractionDigits: 1,
});

function LegacyArchive({
  legacy,
  game,
}: {
  legacy: NonNullable<RankProfile["legacy"]>;
  game: Id;
}) {
  return (
    <details className="rankLegacy">
      <summary>
        {catalog[game].name} 이전 전적 {legacy.matches}판
      </summary>
      <dl className="rankFacts">
        <div>
          <dt>기존 승·무·패</dt>
          <dd>
            {legacy.win}승 {legacy.draw}무 {legacy.loss}패
          </dd>
        </div>
        <div>
          <dt>보존한 이전 XP</dt>
          <dd>{number.format(xpTotal(legacy))} XP</dd>
        </div>
      </dl>
      <p className="rankMuted">
        전체 기간의 이전 전적이에요. 새 계정 레벨과 랭크에는 합산되지 않아요.
      </p>
    </details>
  );
}

function OwnStats({
  stats,
  filter,
}: {
  stats: RankStatistics;
  filter: RankFilter;
}) {
  if (!stats.matches) return <p className="rankEmpty">아직 경기 없음</p>;
  const consistentlyDuel =
    (filter.seats === 2 || catalog[filter.game].max === 2) &&
    filter.division === "solo";
  const calculate =
    filter.division === "team" || consistentlyDuel || !!filter.seats;
  const mainLabel =
    filter.division === "team"
      ? "팀 승률"
      : consistentlyDuel
        ? "승률"
        : "단독 우승률";
  const numerator =
    filter.division === "team" || consistentlyDuel ? stats.win : stats.soloWins;
  return (
    <section aria-label="선택한 경기 전적">
      <dl className="rankFacts rankGameStats">
        <div>
          <dt>완료</dt>
          <dd>{stats.matches}판</dd>
        </div>
        {calculate && (
          <div>
            <dt>{mainLabel}</dt>
            <dd>
              {formatPercent.format(numerator / stats.matches)}{" "}
              <small>
                {numerator}/{stats.matches}판
              </small>
            </dd>
          </div>
        )}
        {filter.division === "team" || consistentlyDuel ? (
          <div>
            <dt>{filter.division === "team" ? "팀 전적" : "전적"}</dt>
            <dd>
              {stats.win}승 {stats.draw}무 {stats.loss}패
            </dd>
          </div>
        ) : (
          <>
            <div>
              <dt>단독 · 공동 우승</dt>
              <dd>
                {stats.soloWins} · {stats.sharedWins}회
              </dd>
            </div>
            <div>
              <dt>평균 순위</dt>
              <dd>
                {stats.averageRank === null
                  ? "확정 순위 없음"
                  : formattedRank.format(stats.averageRank) + "위"}
                {!!stats.rankedPositions && (
                  <small>{stats.rankedPositions}판</small>
                )}
              </dd>
            </div>
          </>
        )}
        {!!stats.survived && (
          <div>
            <dt>생존</dt>
            <dd>{stats.survived}회</dd>
          </div>
        )}
      </dl>
      <p className="rankMuted">
        {stats.matches < 5
          ? "기록을 쌓는 중 · " + stats.matches + "/5판"
          : !calculate
            ? "인원을 선택하면 같은 규모 경기의 우승률을 볼 수 있어요."
            : ""}
      </p>
    </section>
  );
}

function ResultHistory({ matchId }: { matchId: string }) {
  const { state, retry } = useRankRead<RankPersonalResult>(
    "/api/rank/results/" + encodeURIComponent(matchId),
  );
  if (state.phase !== "ready")
    return (
      <RankLoad
        loading={state.phase === "loading"}
        blocked={
          state.phase === "error" && [401, 403, 404].includes(state.status)
        }
        retry={retry}
      />
    );
  const match = state.data;
  const confirmed =
    match.before?.rp !== undefined &&
    match.after?.rp !== undefined &&
    match.before.placed >= match.before.placementGoal &&
    match.after.placed >= match.after.placementGoal;
  return (
    <dl className="rankFacts rankHistoryDetail">
      <div>
        <dt>경기 확정</dt>
        <dd>{date.format(match.endedAt)}</dd>
      </div>
      <div>
        <dt>참가 인원</dt>
        <dd>
          {match.seats}명 · {divisions[match.division]}
        </dd>
      </div>
      <div>
        <dt>내 결과</dt>
        <dd>
          {outcomeText[match.outcome]}
          {match.rank !== null && " · " + match.rank + "위"}
        </dd>
      </div>
      {match.mode === "ranked" && match.after && (
        <div>
          <dt>랭크 결과</dt>
          <dd>
            {confirmed &&
            match.before?.rp !== undefined &&
            match.after.rp !== undefined
              ? number.format(match.before.rp) +
                " → " +
                rpText(match.after.rp) +
                (match.delta !== undefined
                  ? " (" + signedRp(match.delta) + ")"
                  : "")
              : match.after.label}
          </dd>
        </div>
      )}
      <div>
        <dt>이번 경기 경험치</dt>
        <dd>+{match.xp} XP</dd>
      </div>
    </dl>
  );
}

function History({ rows }: { rows: RankHistory[] }) {
  const [selected, setSelected] = useState<string>();
  return (
    <section aria-label="최근 경기" className="rankHistoryBlock">
      <h3>최근 경기</h3>
      {!rows.length ? (
        <p className="rankEmpty">이 조건으로 기록된 경기가 없어요.</p>
      ) : (
        <ol className="rankHistory">
          {rows.map((match) => (
            <li
              key={match.matchId}
              className="rankHistoryLine"
              data-outcome={match.outcome}
            >
              <button
                type="button"
                className="rankHistoryToggle"
                aria-expanded={selected === match.matchId}
                onClick={() =>
                  setSelected(
                    selected === match.matchId ? undefined : match.matchId,
                  )
                }
              >
                <span>
                  <strong>{catalog[match.game].name}</strong>
                  <small>
                    {date.format(match.endedAt)} · {matchMode[match.mode]} ·{" "}
                    {match.seats}명
                  </small>
                </span>
                <b>
                  {match.forfeit
                    ? "기권"
                    : match.sharedWin
                      ? "공동 우승"
                      : outcomeText[match.outcome]}
                </b>
                <span>{match.rank === null ? "—" : match.rank + "위"}</span>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
              {selected === match.matchId && (
                <ResultHistory matchId={match.matchId} />
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function Standings({ path }: { path?: string }) {
  const { state, retry } = useRankRead<{
    entries: RankStanding[];
    filter: RankFilter;
  }>(path);
  if (!path || state.phase !== "ready")
    return (
      <RankLoad loading={!path || state.phase === "loading"} retry={retry} />
    );
  const placed = state.data.entries.filter(
    (entry) =>
      entry.position !== undefined &&
      entry.badge.placed >= entry.badge.placementGoal,
  );
  const other = state.data.entries.filter((entry) => !placed.includes(entry));
  if (!state.data.entries.length)
    return <p className="rankEmpty">표시할 친구 기록이 없어요.</p>;
  return (
    <>
      <p className="rankMuted">
        배치를 마친 나와 전적을 공개한 친구만 순위에 올라요.
      </p>
      {placed.length ? (
        <ol className="rankStandings" aria-label="친구 순위">
          {placed.map((entry) => (
            <li key={entry.username} data-you={entry.me || undefined}>
              <b>{entry.position}위</b>
              <strong>
                @{entry.username}
                {entry.me && <small>나</small>}
              </strong>
              <RankBadgeLine badge={entry.badge} showRp />
              {entry.difference !== undefined && !entry.me && (
                <span className="rankDifference" title="나와의 점수 차">
                  {signedRp(entry.difference)} RP
                </span>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className="rankEmpty">아직 배치를 마친 참가자가 없어요.</p>
      )}
      {!!other.length && (
        <>
          <h3 className="rankSubhead">배치 중</h3>
          <ul className="rankUnplaced">
            {other.map((entry) => (
              <li key={entry.username}>
                <strong>
                  @{entry.username}
                  {entry.me && <small>나</small>}
                </strong>
                <RankBadgeLine badge={entry.badge} />
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function Awards({
  data,
  saved,
}: {
  data: RankProfile;
  saved: (response: RankPreferences) => void;
}) {
  const [preferences, setPreferences] = useState(data.preferences);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  const [shelf, setShelf] = useState<"all" | "earned" | "locked">("all");
  const update = async (change: Partial<RankPreferences>) => {
    if (busy) return;
    setBusy(true);
    setError(false);
    setMessage("");
    try {
      const response = await fetch("/api/rank/preferences", {
        method: "POST",
        credentials: "same-origin",
        signal: AbortSignal.timeout(8000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(change),
      });
      if (!response.ok) throw new Error();
      const next = (await response.json()) as RankPreferences;
      setPreferences(next);
      setMessage("설정을 저장했어요.");
      saved(next);
    } catch {
      setError(true);
      setMessage("설정을 저장하지 못했어요. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  };
  const selected = data.achievements.find(
    (entry) => entry.id === preferences.titleId,
  );
  const entries = achievementCatalog.filter(
    (a) =>
      shelf === "all" ||
      (shelf === "earned") === data.achievements.some((e) => e.id === a.id),
  );
  return (
    <>
      <section className="rankAwardSettings" aria-label="칭호와 공개 설정">
        <label>
          대표 칭호{" "}
          <TableSelect label="대표 칭호"
            disabled={busy}
            value={preferences.titleId ?? ""}
            onValueChange={(value) =>
              void update({ titleId: value || null })
            }
          >
            <option value="">장착 안 함</option>
            {data.achievements.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.title}
              </option>
            ))}
          </TableSelect>
        </label>
        <label>
          <input
            type="checkbox"
            checked={preferences.friendsVisible}
            disabled={busy}
            onChange={(event) =>
              void update({ friendsVisible: event.currentTarget.checked })
            }
          />{" "}
          친구에게 개인 기록 공개
        </label>
        <label>
          <input
            type="checkbox"
            checked={preferences.playful}
            disabled={busy}
            onChange={(event) =>
              void update({ playful: event.currentTarget.checked })
            }
          />{" "}
          내 화면에서 라이벌·연패 표현 보기
        </label>
        <p className="rankMuted">
          비공개로 바꿔도 두 사람이 함께한 경기 기록은 각자 볼 수 있어요.
        </p>
        {message && (
          <p
            role={error ? "alert" : "status"}
            className={error ? "rankError" : "rankMuted"}
          >
            {message}
          </p>
        )}
      </section>
      <section className="rankAwardShelf" aria-label="획득한 칭호와 업적">
        <div className="rankCabinetHead">
          <div>
            <p className="rankKicker">TABLE COLLECTION</p>
            <h3>
              칭호 컬렉션{" "}
              <small>
                {data.achievements.length} / {achievementCatalog.length}
              </small>
            </h3>
          </div>
          <div className="rankShelfFilters" aria-label="칭호 필터">
            {(
              [
                ["all", "전체"],
                ["earned", "획득"],
                ["locked", "도전 중"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={shelf === key}
                onClick={() => setShelf(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <p className="rankMuted">
          승패와 상관없이 쌓이는 나만의 컬렉션. 칭호와 레벨은 RP에 영향을 주지
          않아요.
        </p>
        <ul className="rankCabinet">
          {entries.map((entry) => {
            const earned = data.achievements.find((a) => a.id === entry.id);
            const equipped = selected?.id === entry.id;
            const progress = Math.min(
              entry.goal ?? 0,
              data.achievementProgress?.[entry.id] ?? 0,
            );
            return (
              <li
                key={entry.id}
                data-earned={!!earned}
                data-equipped={equipped}
              >
                <span className="rankMedallion" aria-hidden="true">
                  {earned ? <Award size={28} /> : <LockKeyhole size={24} />}
                </span>
                <div className="rankAchievementCopy">
                  <small>
                    {entry.game ? catalog[entry.game].name : "플레이어 여정"}
                  </small>
                  <strong>{entry.title}</strong>
                  <p>{entry.description}</p>
                  {earned ? (
                    <small>
                      {earned.unlockedAt
                        ? date.format(earned.unlockedAt) + " 획득"
                        : "획득 완료"}
                    </small>
                  ) : entry.goal ? (
                    <div className="rankGoal">
                      <progress
                        max={entry.goal}
                        value={progress}
                        aria-label={entry.title + " 진행"}
                      />
                      <small>
                        {progress} / {entry.goal}
                      </small>
                    </div>
                  ) : (
                    <small>아직 잠겨 있어요</small>
                  )}
                  {!earned && entry.goal && progress === entry.goal && (
                    <small>다음 기권 없는 경기 완료 시 수여</small>
                  )}
                </div>
                {earned && (
                  <button
                    type="button"
                    className="rankEquip"
                    aria-label={
                      entry.title + (equipped ? " 장착 해제" : " 장착")
                    }
                    disabled={busy}
                    onClick={() =>
                      void update({ titleId: equipped ? null : entry.id })
                    }
                  >
                    {equipped ? (
                      <>
                        <Check size={14} /> 장착 중
                      </>
                    ) : (
                      "장착"
                    )}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {!entries.length && (
          <p className="rankEmpty">
            {shelf === "earned"
              ? "첫 판을 끝내고 첫 칭호를 받아 보세요."
              : "모든 칭호를 모았어요."}
          </p>
        )}
        <p className="rankMuted">
          게스트·연습전과 기권은 여정 진행에서 제외돼요. 이전 전적 보관함은
          합산하지 않아요.
        </p>
      </section>
    </>
  );
}

export default function RankAccount({
  profile,
  initialTab,
  matchVersion,
}: {
  profile: Profile;
  initialTab?: Tab;
  matchVersion?: string;
}) {
  const [tab, show] = useState<Tab>(initialTab ?? "games");
  const [filters, setFilters] = useState<RankQuery>(initial);
  const [localPrefs, setLocalPrefs] = useState<RankPreferences>();
  const path =
    "/api/rank/me?" +
    rankQuery(filters) +
    (matchVersion ? "&v=" + encodeURIComponent(matchVersion) : "");
  const { state, retry } = useRankRead<RankProfile>(path);
  const data = state.phase === "ready" ? state.data : undefined;
  const visible =
    data?.username === profile.username
      ? localPrefs
        ? {
            ...data,
            preferences: localPrefs,
            title:
              data.achievements.find(
                (title) => title.id === localPrefs.titleId,
              ) ?? null,
          }
        : data
      : undefined;
  const game =
    filters.game ?? visible?.filter.game ?? profile.recent[0]?.game ?? "one";
  const division = filters.division;
  const seasonId = filters.seasonId ?? visible?.filter.seasonId;
  const stand =
    visible && tab === "standing"
      ? "/api/rank/standings?" +
        rankQuery({ game, division, mode: "ranked", seasonId })
      : undefined;
  const revise = (update: Partial<RankQuery>) =>
    setFilters((prior) => ({ ...prior, page: 0, ...update }));
  const days = visible?.seasons ?? [];
  const total = visible?.xp ?? 0;
  const toward = total % 200;
  const rank = visible?.badge;
  const waiting = state.phase === "loading";
  return (
    <div className="rankAccount">
      {visible && (
        <section className="rankLevel rankMemberPass" aria-label="계정 레벨">
          <span>
            PLAYER LEVEL <strong>Lv. {visible.level}</strong>
          </span>
          <div>
            <p>
              다음 레벨까지 {number.format(200 - toward)} XP · 누적{" "}
              {number.format(total)} XP
            </p>
            <progress
              aria-label="다음 계정 레벨까지 경험치"
              max={200}
              value={toward}
            />
          </div>
          <b className="rankEquippedTitle">
            <Award size={16} aria-hidden="true" />
            {visible.title?.title ?? "나만의 첫 칭호를 찾아보세요"}
          </b>
        </section>
      )}
      <RankTabs<Tab>
        selected={tab}
        change={show}
        tabs={pages}
        label="내 전적 종류"
      >
        {tab !== "awards" && (
          <div className="rankFilters" role="group" aria-label="전적 필터">
            <label>
              게임{" "}
              <TableSelect label="게임"
                value={game}
                onValueChange={(value) =>
                  revise({
                    game: value as Id,
                    division: "solo",
                    seats: undefined,
                  })
                }
              >
                {ids.map((id) => (
                  <option key={id} value={id}>
                    {catalog[id].name}
                  </option>
                ))}
              </TableSelect>
            </label>
            <label>
              시즌{" "}
              <TableSelect label="시즌"
                value={filters.seasonId ?? ""}
                onValueChange={(value) =>
                  revise({ seasonId: value || undefined })
                }
              >
                <option value="">이번 시즌</option>
                {days.map((value) => (
                  <option key={value} value={value}>
                    {seasonLabel(value)}
                  </option>
                ))}
                {filters.seasonId && !days.includes(filters.seasonId) && (
                  <option value={filters.seasonId}>
                    {seasonLabel(filters.seasonId)}
                  </option>
                )}
              </TableSelect>
            </label>
            {game === "yut" && (
              <label>
                부문{" "}
                <TableSelect label="부문"
                  value={division}
                  onValueChange={(value) =>
                    revise({
                      division:
                        value === "team" ? "team" : "solo",
                      seats: undefined,
                    })
                  }
                >
                  <option value="solo">개인전</option>
                  <option value="team">팀전</option>
                </TableSelect>
              </label>
            )}
            {tab === "games" && (
              <>
                <label>
                  모드{" "}
                  <TableSelect label="모드"
                    value={filters.mode}
                    onValueChange={(value) =>
                      revise({
                        mode: value as RankQuery["mode"],
                      })
                    }
                  >
                    <option value="all">전체</option>
                    <option value="normal">일반전</option>
                    <option value="ranked">랭크전</option>
                  </TableSelect>
                </label>
                <label>
                  인원{" "}
                  <TableSelect label="인원"
                    value={filters.seats ?? ""}
                    onValueChange={(value) =>
                      revise({
                        seats: Number(value) || undefined,
                      })
                    }
                  >
                    <option value="">전체</option>
                    {playerCounts(game).map((seats) => (
                      <option key={seats} value={seats}>
                        {seats}명
                      </option>
                    ))}
                  </TableSelect>
                </label>
              </>
            )}
          </div>
        )}
        {!visible ? (
          <RankLoad loading={waiting} retry={retry} />
        ) : tab === "standing" ? (
          <Standings path={stand} />
        ) : tab === "awards" ? (
          <Awards data={visible} saved={setLocalPrefs} />
        ) : (
          rank && (
            <>
              <section className="rankGameBadge" aria-label="게임 등급">
                <RankBadgeLine badge={rank} showRp />
                <div>
                  {rank.placed < rank.placementGoal ? (
                    <div>
                      <div
                        className="rankPlacementMarks"
                        aria-label={`배치 ${rank.placed}/5 완료`}
                      >
                        {Array.from({ length: 5 }, (_, i) => (
                          <span key={i} data-complete={i < rank.placed}>
                            {i < rank.placed ? <Check size={15} /> : i + 1}
                          </span>
                        ))}
                      </div>
                      <p>
                        랭크 {rank.placementGoal - rank.placed}판을 더 마치면
                        등급이 열려요.
                      </p>
                    </div>
                  ) : (
                    <>
                      {rank.highest && (
                        <p>
                          시즌 최고 <strong>{rank.highest}</strong>
                          {rank.highestRp !== undefined &&
                            " · " + rpText(rank.highestRp)}
                        </p>
                      )}
                      {visible.nextRp !== undefined &&
                        rank.rp !== undefined && (
                          <p>
                            다음 등급까지{" "}
                            {rpText(Math.max(0, visible.nextRp - rank.rp))}
                          </p>
                        )}
                    </>
                  )}
                </div>
              </section>
              {rank && <RankGuide badge={rank} />}
              <OwnStats stats={visible.stats} filter={visible.filter} />
              {visible.legacy && (
                <LegacyArchive
                  legacy={visible.legacy}
                  game={visible.filter.game}
                />
              )}
              {(visible.rivals?.rival || visible.rivals?.nemesis) && (
                <p className="rankRivalNotes">
                  {visible.rivals.rival && (
                    <span>
                      라이벌 <strong>@{visible.rivals.rival}</strong>
                    </span>
                  )}
                  {visible.rivals.nemesis && (
                    <span>
                      천적 <strong>@{visible.rivals.nemesis}</strong>
                    </span>
                  )}
                </p>
              )}
              <History rows={visible.recent} key={path} />
              {((filters.page ?? 0) > 0 || visible.hasMore) && (
                <nav className="rankPager" aria-label="경기 기록 페이지">
                  <button
                    type="button"
                    className="rankSecondary"
                    disabled={!filters.page}
                    onClick={() => revise({ page: (filters.page ?? 0) - 1 })}
                  >
                    <ChevronLeft size={16} aria-hidden="true" /> 이전
                  </button>
                  <span>{(filters.page ?? 0) + 1}쪽</span>
                  <button
                    type="button"
                    className="rankSecondary"
                    disabled={!visible.hasMore}
                    onClick={() => revise({ page: (filters.page ?? 0) + 1 })}
                  >
                    다음 <ChevronRight size={16} aria-hidden="true" />
                  </button>
                </nav>
              )}
            </>
          )
        )}
      </RankTabs>
    </div>
  );
}
