import {
  RP_SCALE,
  displayRp,
  displayRpDelta,
  displayBadge,
  displayPersonalResult,
  nextDisplayRp,
} from "../shared/rank-scale.ts";
import {
  achievementCatalog,
  achievementNames,
} from "../shared/rank-achievements.ts";
import { createHash, randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import type { Id } from "../shared/games.ts";
import type {
  RankBadge,
  RankCanonical,
  RankDivision,
  RankFilter,
  RankHistory,
  RankMode,
  RankOwnOutcome,
  RankPairOutcome,
  RankPersonalResult,
  RankPreferences,
  RankProfile,
  RankRivalProfile,
  RankSeatBadge,
  RankStanding,
  RankTitle,
  RankVersus,
} from "../shared/rank.ts";
import type { MatchRecord } from "./database.ts";
import type { FriendStore } from "./friend-store.ts";
import {
  RANK_BASE,
  RANK_POLICY,
  LEGACY_RANK_POLICY,
  supportedRankPolicy,
  legacyRatingDeltas,
  dayKst,
  nextRp,
  pair,
  rankBadge,
  ratingDeltas,
  resetRp,
  seasonBefore,
  seasonKst,
  validCanonical,
} from "./rank-rules.ts";

const titleNames = achievementNames;
type Value = string | number | null;
type Line = {
  userId: number;
  rp: number;
  played: number;
  peak?: number;
  name?: string;
};
type MatchInput = {
  matchId: string;
  game: Id;
  division: RankDivision;
  mode: RankMode;
  users: number[];
  names?: string[];
  rules: Record<string, string | boolean | number>;
  startedAt: number;
};
type MatchDb = {
  id: string;
  owner: string;
  game: Id;
  season: string;
  division: RankDivision;
  mode: RankMode;
  policy: string;
  lineup: string;
  started: number;
  ended: number | null;
  status: "started" | "final" | "void";
  result_hash: string | null;
  void_reason: string | null;
};
type Ladder = { rp: number; peak: number | null; played: number };
type Personal = RankPersonalResult & {
  quickRival?: {
    id: number;
    displayName?: string;
    before: RankVersus;
    after: RankVersus;
    story?: string;
  };
};
type RankedHistoryRow = {
  id: string;
  game: Id;
  ended: number;
  mode: RankMode;
  division: RankDivision;
  size: number;
  outcome: RankOwnOutcome;
  rank_no: number | null;
  forfeit: number;
  shared_win: number;
  before_rp: number | null;
  after_rp: number | null;
  before_played: number | null;
  after_played: number | null;
  top: number;
};
const emptyVersus = (): RankVersus => ({
  win: 0,
  loss: 0,
  draw: 0,
  unknown: 0,
  team: 0,
  together: 0,
  comparable: 0,
  recent: [],
});
const json = <T>(encoded: string) => JSON.parse(encoded) as T;
const invert = (o: RankPairOutcome): RankPairOutcome =>
  o === "win" ? "loss" : o === "loss" ? "win" : o;
function comparable(o: RankPairOutcome): o is "win" | "loss" | "draw" {
  return o !== "unknown" && o !== "team";
}
function addPair(v: RankVersus, outcome: RankPairOutcome) {
  const next = { ...v, [outcome]: v[outcome] + 1, together: v.together + 1 };
  if (comparable(outcome)) {
    next.comparable++;
    next.recent = [...v.recent, outcome].slice(-5);
  }
  return next;
}

// Preserve the v4 hash format for receipts already written on earlier versions.
function evidence(canonical: RankCanonical) {
  const seats = [...canonical.results].sort((a, b) => a.seat - b.seat);
  const units = canonical.units
    .map((u) => ({ ...u, seats: [...u.seats].sort((a, b) => a - b) }))
    .sort((a, b) => a.seats[0] - b.seats[0]);
  const hash = createHash("sha256")
    .update(
      JSON.stringify({
        shape: canonical.shape,
        units,
        seats: seats.map((s) => ({
          ...s,
          proof: [...new Set(s.proof ?? [])].sort(),
        })),
      }),
    )
    .digest("hex");
  return { seats, units, hash };
}

export function rankStore(
  db: DatabaseSync,
  tx: <T>(run: () => T) => T,
  friends: FriendStore,
) {
  const owner = randomUUID(),
    expiry = 180_000;
  const prepare = (sql: string) => db.prepare(sql);
  const getMatch = (matchId: string) =>
    prepare("SELECT * FROM rank_matches WHERE id=?").get(matchId) as
      MatchDb | undefined;
  function readLadder(
    id: number,
    game: Id,
    division: RankDivision,
    season: string,
  ): Line {
    const select = prepare(
      "SELECT rp,played,peak FROM rank_ladders WHERE user_id=? AND game=? AND division=? AND season=?",
    );
    const current = select.get(id, game, division, season) as
      Ladder | undefined;
    if (current)
      return {
        userId: id,
        rp: current.rp,
        played: current.played,
        peak: current.peak ?? undefined,
      };
    const prev = select.get(id, game, division, seasonBefore(season)) as
      Ladder | undefined;
    return {
      userId: id,
      rp: prev && prev.played >= 5 ? resetRp(prev.rp) : RANK_BASE,
      played: 0,
    };
  }
  function voidInternal(id: string, reason: string, at: number) {
    const result = prepare(
      "UPDATE rank_matches SET status='void', void_reason=?,ended=? WHERE id=? AND status='started' AND NOT EXISTS(SELECT 1 FROM rank_settlement_queue q WHERE q.match_id=rank_matches.id)",
    ).run(reason, at, id);
    if (result.changes)
      prepare("DELETE FROM rank_locks WHERE match_id=?").run(id);
  }
  function cleanExpired(at: number) {
    const stale = prepare(
      "SELECT id FROM rank_matches m WHERE status='started' AND NOT EXISTS(SELECT 1 FROM rank_instances i WHERE i.id=m.owner AND i.heartbeat>=?)",
    ).all(at - expiry);
    for (const row of stale)
      voidInternal(
        String(row.id),
        "경기 서버가 종료되어 정산되지 않았어요.",
        at,
      );
    prepare("DELETE FROM rank_instances WHERE heartbeat < ?").run(at - expiry);
  }
  function heartbeat(when = Date.now()) {
    tx(() => {
      prepare(
        "INSERT INTO rank_instances VALUES(?,?) ON CONFLICT(id) DO UPDATE SET heartbeat=excluded.heartbeat",
      ).run(owner, when);
      cleanExpired(when);
    });
  }
  function begin(input: MatchInput): string | undefined {
    return tx(() => {
      heartbeatWrite(input.startedAt);
      cleanExpired(input.startedAt);
      if (
        input.users.length < 2 ||
        new Set(input.users).size !== input.users.length
      )
        return "참가 계정을 확인해 주세요.";
      if (
        input.mode === "ranked" &&
        input.users.some((id) =>
          prepare("SELECT 1 FROM rank_locks WHERE user_id=?").get(id),
        )
      )
        return "이미 다른 방에서 랭크전을 진행 중인 참가자가 있어요.";
      const season = seasonKst(input.startedAt);
      const lineup = input.users.map((id, index) => ({
        ...(input.mode === "ranked"
          ? readLadder(id, input.game, input.division, season)
          : { userId: id, rp: RANK_BASE, played: 0 }),
        name: input.names?.[index],
      }));

      prepare(
        "INSERT INTO rank_matches(id,owner,game,division,season,mode,policy,lineup,rules,started,status) VALUES(?,?,?,?,?,?,?,?,?,?,'started')",
      ).run(
        input.matchId,
        owner,
        input.game,
        input.division,
        season,
        input.mode,
        RANK_POLICY,
        JSON.stringify(lineup),
        JSON.stringify(input.rules),
        input.startedAt,
      );
      if (input.mode === "ranked")
        for (const id of [...input.users].sort((a, b) => a - b))
          prepare("INSERT INTO rank_locks VALUES(?,?)").run(id, input.matchId);
    });
  }
  function heartbeatWrite(at: number) {
    prepare(
      "INSERT INTO rank_instances VALUES(?,?) ON CONFLICT(id) DO UPDATE SET heartbeat=excluded.heartbeat",
    ).run(owner, at);
  }
  const username = (id: number) =>
    prepare("SELECT username FROM users WHERE id=?").get(id)?.username as
      string | undefined;
  const xpTotal = (id: number) =>
    Number(
      prepare(
        "SELECT coalesce(sum(xp),0) as total FROM rank_xp WHERE user_id=?",
      ).get(id)?.total,
    );
  const levelOf = (id: number) => 1 + Math.floor(xpTotal(id) / 200);
  function preferences(id: number): RankPreferences {
    const row = prepare(
      "SELECT friends_visible,playful,title FROM rank_preferences WHERE user_id=?",
    ).get(id);
    return {
      friendsVisible: row?.friends_visible !== 0,
      playful: row?.playful !== 0,
      titleId: (row?.title as string | null) ?? null,
    };
  }
  function hasTitle(id: number, title: string) {
    return !!prepare(
      "SELECT 1 FROM rank_awards WHERE user_id=? AND achievement=?",
    ).get(id, title);
  }
  function setPreferences(id: number, patch: Partial<RankPreferences>) {
    return tx(() => {
      if (patch.titleId && !hasTitle(id, patch.titleId)) return;
      const value = { ...preferences(id), ...patch };
      prepare(
        "INSERT INTO rank_preferences VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET friends_visible=excluded.friends_visible,playful=excluded.playful,title=excluded.title",
      ).run(
        id,
        Number(value.friendsVisible),
        Number(value.playful),
        value.titleId,
      );
      return value;
    });
  }
  function visible(subject: number, viewer: number) {
    return (
      viewer === subject ||
      (friends.mutual(viewer, subject) && preferences(subject).friendsVisible)
    );
  }
  function badge(
    id: number,
    f: Pick<RankFilter, "game" | "division" | "seasonId">,
    showRp = true,
  ): RankBadge {
    const r = readLadder(id, f.game, f.division, f.seasonId);
    return displayBadge(rankBadge(r.rp, r.played, r.peak, showRp));
  }
  const fields =
    "m.id,m.game,m.ended,m.mode,m.division,json_array_length(m.lineup) size,r.outcome,r.rank_no,r.forfeit,r.shared_win,r.before_rp,r.after_rp,r.before_played,r.after_played,(SELECT count(*) FROM rank_results win WHERE win.match_id=m.id AND win.outcome='win') top";
  function filterSql(f: RankFilter) {
    const args: Value[] = [f.game, f.division, f.seasonId];
    let sql =
      " AND m.game=? AND m.division=? AND m.season=? AND m.status='final'";
    if (f.mode !== "all") {
      sql += " AND m.mode=?";
      args.push(f.mode);
    }
    if (f.seats) {
      sql += " AND json_array_length(m.lineup)=?";
      args.push(f.seats);
    }
    return { sql, args };
  }
  function historyRow(row: RankedHistoryRow): RankHistory {
    return {
      rpScale: RP_SCALE,
      matchId: row.id,
      game: row.game,
      division: row.division,
      endedAt: row.ended,
      mode: row.mode,
      seats: row.size,
      outcome: row.outcome,
      rank: row.rank_no,
      forfeit: !!row.forfeit,
      sharedWin: !!row.shared_win,
      delta:
        row.before_played !== null &&
        row.before_played >= 5 &&
        row.before_rp !== null &&
        row.after_rp !== null
          ? displayRpDelta(row.before_rp, row.after_rp)
          : undefined,
    };
  }
  function stats(id: number, f: RankFilter) {
    const { sql, args } = filterSql(f);
    const row = prepare(`
      SELECT count(*) matches, coalesce(sum(r.outcome='win'),0) win, coalesce(sum(r.outcome='draw'),0) draw,
        coalesce(sum(r.outcome='loss'),0) loss, coalesce(sum(r.outcome='survived'),0) survived,
        count(r.rank_no) rankedPositions, avg(r.rank_no) averageRank,
        coalesce(sum(r.outcome='win' AND m.division='solo' AND 1=(SELECT count(*) FROM rank_results w WHERE w.match_id=m.id AND w.outcome='win')),0) soloWins,
        coalesce(sum(r.shared_win AND m.division='solo'),0) sharedWins
      FROM rank_results r JOIN rank_matches m ON m.id=r.match_id WHERE r.user_id=? ${sql}
    `).get(id, ...args)!;
    return {
      matches: Number(row.matches),
      win: Number(row.win),
      draw: Number(row.draw),
      loss: Number(row.loss),
      survived: Number(row.survived),
      soloWins: Number(row.soloWins),
      sharedWins: Number(row.sharedWins),
      rankedPositions: Number(row.rankedPositions),
      averageRank: row.averageRank === null ? null : Number(row.averageRank),
    };
  }
  function pairRows(id: number, other: number, f: RankFilter, limit?: number) {
    const { sql, args } = filterSql(f);
    const low = Math.min(id, other),
      high = Math.max(id, other),
      max = limit ? " LIMIT " + Number(limit) : "";
    return prepare(`SELECT ${fields}, p.outcome AS relation FROM rank_pairs p JOIN rank_matches m ON m.id=p.match_id
      JOIN rank_results r ON r.match_id=m.id AND r.user_id=? WHERE p.low_user=? AND p.high_user=? ${sql}
      ORDER BY m.ended DESC,m.id DESC ${max}`)
      .all(id, low, high, ...args)
      .map((r) => {
        const row = r as RankedHistoryRow & { relation: RankPairOutcome };
        return {
          ...row,
          pair: low === id ? row.relation : invert(row.relation),
        };
      });
  }
  function pairSummary(id: number, other: number, f: RankFilter) {
    const { sql, args } = filterSql(f);
    const low = Math.min(id, other),
      high = Math.max(id, other);
    const where =
      " FROM rank_pairs p JOIN rank_matches m ON m.id=p.match_id WHERE p.low_user=? AND p.high_user=?" +
      sql;
    const summary = emptyVersus();
    for (const row of prepare(
      "SELECT p.outcome AS relation,count(*) AS n " +
        where +
        " GROUP BY p.outcome",
    ).all(low, high, ...args)) {
      const rel = row.relation as RankPairOutcome,
        o = low === id ? rel : invert(rel),
        n = Number(row.n);
      summary[o] = n;
      summary.together += n;
      if (comparable(o)) summary.comparable += n;
    }
    const source = prepare(
      "SELECT p.outcome AS relation " +
        where +
        " AND p.outcome IN ('win','loss','draw') ORDER BY m.ended DESC,m.id DESC LIMIT 5",
    ).all(low, high, ...args);
    summary.recent = source.reverse().map((row) => {
      const rel = row.relation as "win" | "loss" | "draw";
      return (low === id ? rel : invert(rel)) as "win" | "loss" | "draw";
    });
    return summary;
  }
  function recentRank(player: number, f: RankFilter) {
    const { sql, args } = filterSql(f);
    return prepare(`SELECT ${fields} FROM rank_results r JOIN rank_matches m ON m.id=r.match_id
      WHERE r.user_id=? ${sql} ORDER BY m.ended DESC,m.id DESC LIMIT 11 OFFSET ?`).all(
      player,
      ...args,
      10 * f.page,
    ) as RankedHistoryRow[];
  }
  const filterFor = (m: MatchDb): RankFilter => ({
    game: m.game,
    division: m.division,
    seasonId: m.season,
    mode: m.mode,
    page: 0,
  });
  function singleWin(m: MatchDb, outcome: RankOwnOutcome, topCount: number) {
    return outcome === "win" && (m.division === "team" || topCount === 1);
  }
  function gameStreak(id: number, f: RankFilter, onlySurvival = false) {
    const { sql, args } = filterSql(f);
    const rows = prepare(
      `SELECT ${fields} FROM rank_results r JOIN rank_matches m ON m.id=r.match_id WHERE r.user_id=? ${sql} ORDER BY m.ended DESC,m.id DESC LIMIT 50`,
    ).all(id, ...args) as RankedHistoryRow[];
    let streak = 0;
    for (const row of rows) {
      if (
        onlySurvival
          ? row.outcome === "survived"
          : row.outcome === "win" && (row.division === "team" || row.top === 1)
      )
        streak++;
      else break;
    }
    return streak;
  }
  function chooseStory(
    line: Line,
    other: Line,
    before: RankVersus,
    m: MatchDb,
    tops: number,
    own: RankOwnOutcome,
  ): [number, string] | undefined {
    if (!preferences(line.userId).playful) return;
    if (before.loss > before.win && before.loss === before.win + 1)
      return [1, "다시 동률을 만들었어요."];
    if (before.win === before.loss && before.win > 0)
      return [1, "이번 판으로 앞섰어요."];
    let streak = 0;
    for (const row of [...before.recent].reverse()) {
      if (row !== "loss") break;
      streak++;
    }
    if (streak >= 3) return [2, `맞대결 ${streak}연패를 끊었어요.`];
    const otherStreak = gameStreak(other.userId, filterFor(m));
    if (singleWin(m, own, tops) && otherStreak >= 3)
      return [3, `친구의 ${otherStreak}연승을 멈췄어요.`];
    if (
      m.mode === "ranked" &&
      line.played >= 5 &&
      other.played >= 5 &&
      other.rp - line.rp >= 200
    )
      return [4, `나보다 ${other.rp - line.rp} RP 높은 친구에게 앞섰어요.`];
    if (before.recent.at(-1) === "loss")
      return [5, "지난번 패배를 설욕했어요."];
    if (!before.together) return [6, "첫 맞대결에서 앞섰어요."];
  }
  function publicTitle(id: number): RankTitle | null {
    const t = preferences(id).titleId;
    return t && titleNames[t] && hasTitle(id, t)
      ? { id: t, title: titleNames[t] }
      : null;
  }
  function pinnedAchievements(id: number): RankTitle[] {
    return prepare(
      "SELECT achievement,awarded FROM rank_awards WHERE user_id=? ORDER BY awarded DESC,achievement",
    )
      .all(id)
      .flatMap((row) => {
        const id = String(row.achievement);
        return titleNames[id]
          ? [{ id, title: titleNames[id], unlockedAt: Number(row.awarded) }]
          : [];
      });
  }
  const priorProof = (id: number, proof: string) =>
    Number(
      prepare(
        "SELECT count(*) AS n FROM rank_results r, json_each(r.evidence) p WHERE r.user_id=? AND p.value=?",
      ).get(id, proof)?.n,
    );
  function milestoneProgress(id: number) {
    const row =
      prepare(`SELECT count(*) completed, count(DISTINCT m.game) games,
      coalesce(sum(m.division='team'),0) teams
      FROM rank_results r JOIN rank_matches m ON m.id=r.match_id
      WHERE r.user_id=? AND r.forfeit=0 AND m.status='final'`).get(id)!;
    const placed = Number(
      prepare(
        "SELECT count(*) n FROM rank_ladders WHERE user_id=? AND played>=5",
      ).get(id)?.n,
    );
    return {
      "table-first": Number(row.completed),
      "table-regular": Number(row.completed),
      "table-explorer": Number(row.games),
      "table-partner": Number(row.teams),
      "table-placed": placed,
    };
  }
  function milestoneAwards(m: MatchDb, line: Line) {
    const counts = milestoneProgress(line.userId);
    counts["table-first"]++;
    counts["table-regular"]++;
    const seen =
      prepare(`SELECT 1 FROM rank_results r JOIN rank_matches m ON m.id=r.match_id
      WHERE r.user_id=? AND m.game=? AND r.forfeit=0 AND m.status='final' LIMIT 1`).get(
        line.userId,
        m.game,
      );
    if (!seen) counts["table-explorer"]++;
    if (m.division === "team") counts["table-partner"]++;
    if (m.mode === "ranked" && line.played + 1 >= 5) counts["table-placed"]++;
    return achievementCatalog
      .filter(
        (a) => a.goal && (counts[a.id as keyof typeof counts] ?? 0) >= a.goal,
      )
      .map((a) => a.id);
  }
  function awardIds(
    m: MatchDb,
    line: Line,
    seat: RankCanonical["results"][number],
    top: number,
    opponents: Line[],
  ) {
    if (seat.forfeit) return [];
    const proof = new Set(seat.proof ?? []),
      win = singleWin(m, seat.outcome, top),
      id = line.userId;
    const title: string[] = [];
    if (m.game === "one" && proof.has("one-last-card") && win)
      title.push("one-last-card");
    if (m.game === "yacht" && proof.has("yacht-yacht"))
      title.push("yacht-yacht");
    if (
      m.game === "stud" &&
      proof.has("stud-showdown-win") &&
      win &&
      priorProof(id, "stud-showdown-win") >= 2
    )
      title.push("stud-showdown");
    if (m.game === "blackjack" && proof.has("blackjack-exact-21") && win)
      title.push("blackjack-21");
    if (m.game === "liar" && proof.has("liar-two-calls"))
      title.push("liar-call");
    if (
      m.game === "gomoku" &&
      m.mode === "ranked" &&
      win &&
      gameStreak(id, filterFor(m)) >= 2
    )
      title.push("gomoku-streak");
    if (m.game === "hearts" && proof.has("hearts-zero"))
      title.push("hearts-clean");
    if (m.game === "sevens" && win) {
      const past = prepare(
        "SELECT count(*) AS n FROM rank_results r JOIN rank_matches m ON m.id=r.match_id WHERE r.user_id=? AND r.outcome='win' AND m.game='sevens' AND 1=(SELECT count(*) FROM rank_results o WHERE o.match_id=m.id AND o.outcome='win')",
      ).get(id);
      if (Number(past?.n) >= 6) title.push("sevens-seven");
    }
    if (m.game === "eights" && proof.has("eights-played-eight") && win)
      title.push("eights-eight");
    if (m.game === "domino" && proof.has("domino-empty-hand") && win)
      title.push("domino-empty");
    if (m.game === "yut" && proof.has("yut-stack-finish") && win)
      title.push("yut-stack");
    if (m.game === "world-trip" && proof.has("world-three-landmarks"))
      title.push("world-landmark");
    if (
      m.game === "oldmaid" &&
      seat.outcome === "survived" &&
      gameStreak(id, { ...filterFor(m), mode: "all" }, true) >= 4
    )
      title.push("oldmaid-survive");
    if (
      m.game === "chess" &&
      proof.has("chess-checkmate") &&
      win &&
      priorProof(id, "chess-checkmate") >= 2
    )
      title.push("chess-mate");
    if (
      m.game === "janggi" &&
      m.mode === "ranked" &&
      win &&
      opponents.some((o) => o.rp - line.rp >= 100)
    )
      title.push("janggi-upset");
    if (m.game === "journey" && proof.has("journey-five-riders"))
      title.push("journey-family");
    return [
      ...title,
      ...(m.policy === RANK_POLICY ? milestoneAwards(m, line) : []),
    ];
  }
  // Separate fsynced intake from settlement: a failed XP/legacy write must
  // roll back the ledger, but not the authoritative finish that players saw.
  function stage(match: MatchRecord, official: RankCanonical) {
    tx(() => {
      const m = getMatch(match.id);
      if (!m || m.game !== match.game) throw Error("rank match mismatch");
      const lineup = json<Line[]>(m.lineup);
      if (
        !supportedRankPolicy(m.policy) ||
        !Number.isSafeInteger(match.endedAt) ||
        !validCanonical(official, lineup.length, m.division === "team") ||
        match.players.length !== lineup.length ||
        match.players.some(
          (p, i) =>
            p.userId !== lineup[i].userId ||
            !["win", "loss", "draw"].includes(p.outcome),
        )
      )
        throw Error("invalid settlement evidence");
      const { seats, units, hash } = evidence(official);
      if (m.status === "void") throw Error("rank match already void");
      if (m.status === "final") {
        if (m.result_hash !== hash) throw Error("rank result conflict");
        return;
      }
      const packed = JSON.stringify({
        shape: official.shape,
        units,
        results: seats,
      });
      const outcomes = JSON.stringify(match.players.map((p) => p.outcome));
      const row = prepare(
        "SELECT canonical,outcomes FROM rank_settlement_queue WHERE match_id=?",
      ).get(match.id);
      if (row) {
        // The first timestamp is authoritative, even on a later/reordered retry.
        if (
          evidence(json<RankCanonical>(String(row.canonical))).hash !== hash ||
          row.outcomes !== outcomes
        )
          throw Error("rank result conflict");
        return;
      }
      prepare(
        "INSERT INTO rank_settlement_queue(match_id,ended,canonical,outcomes) VALUES(?,?,?,?)",
      ).run(match.id, match.endedAt, packed, outcomes);
    });
  }

  /** Results, legacy record, Elo, H2H, titles and XP share this writer transaction. */
  function settle(
    id: string,
    endedAt: number,
    canonical: RankCanonical,
    legacy?: () => void,
  ) {
    return tx(() => {
      const m = getMatch(id);
      if (!m) throw Error("rank match missing");
      const lineup = json<Line[]>(m.lineup);
      if (!validCanonical(canonical, lineup.length, m.division === "team"))
        throw Error("bad ranking evidence");
      const { seats, units, hash } = evidence(canonical);
      if (m.status === "final") {
        if (m.result_hash !== hash) throw Error("rank result conflict");
        return;
      }
      if (m.status === "void") throw Error("rank match already void");
      if (!supportedRankPolicy(m.policy))
        throw Error("unknown rank policy version");
      const ranked = m.mode === "ranked",
        division = m.division;
      const filter = filterFor(m);
      const delta = ranked
        ? (m.policy === LEGACY_RANK_POLICY ? legacyRatingDeltas : ratingDeltas)(
            m.game,
            units,
            lineup.map((p) => p.rp),
          )
        : lineup.map(() => 0);
      const tops = seats.filter((s) => s.outcome === "win").length;
      const findUnit = (seat: number) =>
        units.find((u) => u.seats.includes(seat))!;
      const pairAt = (i: number, j: number) =>
        pair(
          findUnit(i),
          findUnit(j),
          canonical.shape === "ordered" &&
            seats[i].outcome === "draw" &&
            seats[j].outcome === "draw",
        );
      const beforeHistory = lineup.map((p, i) =>
        lineup.map((o, j) =>
          i === j ? undefined : pairSummary(p.userId, o.userId, filter),
        ),
      );
      // Evaluate awards and opponent streaks before inserting any player result for this match.
      const awards = seats.map((s, i) =>
        awardIds(
          m,
          lineup[i],
          s,
          tops,
          lineup.filter((_, j) => j !== i),
        ),
      );
      const rivals = lineup.map((line, i) => {
        const candidates = lineup
          .flatMap((other, j) => {
            if (
              i === j ||
              !visible(other.userId, line.userId) ||
              !friends.mutual(line.userId, other.userId)
            )
              return [];
            const relation = pairAt(i, j);
            if (relation !== "win") return [];
            const before = beforeHistory[i][j]!;
            const note = chooseStory(
              line,
              other,
              before,
              m,
              tops,
              seats[i].outcome,
            );
            return note
              ? [
                  {
                    id: other.userId,
                    displayName: other.name,
                    before,
                    after: addPair(before, relation),
                    story: note[1],
                    priority: note[0],
                  },
                ]
              : [];
          })
          .sort(
            (a, b) =>
              a.priority - b.priority ||
              b.before.comparable - a.before.comparable ||
              a.id - b.id,
          );
        const r = candidates[0];
        return r
          ? {
              id: r.id,
              displayName: r.displayName,
              before: r.before,
              after: r.after,
              story: r.story,
            }
          : undefined;
      });
      for (const [i, o] of seats.entries()) {
        const line = lineup[i],
          registered = line.userId;
        const peak =
          ranked && line.played + 1 >= 5
            ? Math.max(line.peak ?? -Infinity, line.rp + delta[i])
            : undefined;
        if (ranked)
          prepare(`INSERT INTO rank_ladders VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(user_id,game,division,season)
          DO UPDATE SET rp=excluded.rp,peak=excluded.peak,played=excluded.played,changed=excluded.changed`).run(
            registered,
            m.game,
            division,
            m.season,
            line.rp + delta[i],
            peak ?? null,
            line.played + 1,
            endedAt,
          );
        const day = dayKst(endedAt);
        const today = Number(
          prepare(
            "SELECT coalesce(sum(xp),0) as total FROM rank_xp WHERE user_id=? AND day=?",
          ).get(registered, day)?.total,
        );
        const xp = o.forfeit
          ? 0
          : Math.max(0, Math.min(300 - today, ranked ? 30 : 20));
        prepare("INSERT INTO rank_xp VALUES(?,?,?,?,?)").run(
          id,
          registered,
          day,
          xp,
          o.forfeit ? "forfeit" : "finish",
        );
        const earned = awards[i].flatMap((a) => {
          const result = prepare(
            "INSERT OR IGNORE INTO rank_awards VALUES(?,?,?,?)",
          ).run(registered, a, id, endedAt);
          return result.changes
            ? [{ id: a, title: titleNames[a], unlockedAt: endedAt }]
            : [];
        });
        const receipt: Personal = {
          matchId: id,
          game: m.game,
          seasonId: m.season,
          division,
          mode: m.mode,
          outcome: o.outcome,
          rank: o.rank,
          sharedWin: o.sharedWin,
          endedAt,
          seats: lineup.length,
          xp,
          achievements: earned,
          quickRival: rivals[i],
          before: ranked
            ? rankBadge(line.rp, line.played, line.peak)
            : undefined,
          after: ranked
            ? rankBadge(line.rp + delta[i], line.played + 1, peak)
            : undefined,
          delta: ranked && line.played >= 5 ? delta[i] : undefined,
          nextRp:
            ranked && line.played + 1 >= 5
              ? nextRp(line.rp + delta[i])
              : undefined,
        };
        prepare(
          "INSERT INTO rank_results VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
        ).run(
          id,
          registered,
          i,
          findUnit(i).group,
          o.rank,
          o.outcome,
          Number(!!o.forfeit),
          Number(!!o.sharedWin),
          ranked ? line.rp : null,
          ranked ? line.rp + delta[i] : null,
          ranked ? line.played : null,
          ranked ? line.played + 1 : null,
          line.peak ?? null,
          peak ?? null,
          JSON.stringify(o.proof ?? []),
          JSON.stringify(receipt),
        );
      }
      for (const [i, a] of lineup.entries())
        for (let j = i + 1; j < lineup.length; j++) {
          const b = lineup[j],
            low = Math.min(a.userId, b.userId),
            high = Math.max(a.userId, b.userId);
          const relation = pairAt(i, j);
          prepare("INSERT INTO rank_pairs VALUES(?,?,?,?)").run(
            id,
            low,
            high,
            low === a.userId ? relation : invert(relation),
          );
        }
      legacy?.();
      prepare(
        "UPDATE rank_matches SET status='final',result_hash=?,shape=?,ended=?,result_version=1 WHERE id=?",
      ).run(hash, canonical.shape, endedAt, id);
      prepare("DELETE FROM rank_locks WHERE match_id=?").run(id);
      prepare("DELETE FROM rank_settlement_queue WHERE match_id=?").run(id);
    });
  }
  // Another process may already have consumed an item. settle()'s in-lock
  // status/hash check makes a concurrent or repeated replay a no-op.
  function finishStaged(id: string, legacy: (match: MatchRecord) => void) {
    const row = prepare(`SELECT q.ended,q.canonical,q.outcomes,m.game,m.lineup
      FROM rank_settlement_queue q JOIN rank_matches m ON m.id=q.match_id
      WHERE q.match_id=?`).get(id);
    if (!row) {
      if (getMatch(id)?.status === "final") return;
      throw Error("rank finish not staged");
    }
    const outcomes = json<MatchRecord["players"][number]["outcome"][]>(
      String(row.outcomes),
    );
    const endedAt = Number(row.ended);
    const match: MatchRecord = {
      id,
      game: row.game as Id,
      endedAt,
      players: json<Line[]>(String(row.lineup)).map((p, i) => ({
        userId: p.userId,
        outcome: outcomes[i],
      })),
    };
    settle(id, endedAt, json<RankCanonical>(String(row.canonical)), () =>
      legacy(match),
    );
  }
  function personal(
    id: string,
    viewer: number,
  ): RankPersonalResult | undefined {
    const row = prepare(
      "SELECT r.personal,m.lineup FROM rank_results r JOIN rank_matches m ON m.id=r.match_id WHERE r.match_id=? AND r.user_id=? AND m.status='final'",
    ).get(id, viewer);
    if (!row) return;
    const { quickRival, ...base } = json<Personal>(String(row.personal));
    if (
      quickRival &&
      visible(quickRival.id, viewer) &&
      preferences(viewer).playful
    ) {
      const name = username(quickRival.id);
      if (name)
        base.rival = {
          username: name,
          displayName: quickRival.displayName,
          before: quickRival.before,
          after: quickRival.after,
          story: quickRival.story,
        };
      // Stored stories and receipts stay in their original ledger units. Only
      // this exact numeric story gets a presentation conversion, from immutable
      // match-start endpoints, after the existing visibility check.
      if (
        base.rival &&
        /^나보다 \d+ RP 높은 친구에게 앞섰어요\.$/.test(base.rival.story ?? "")
      ) {
        const lineup = json<Line[]>(String(row.lineup));
        const own = lineup.find((p) => p.userId === viewer);
        const other = lineup.find((p) => p.userId === quickRival.id);
        base.rival.story =
          own && other
            ? `나보다 ${displayRp(other.rp) - displayRp(own.rp)} RP 높은 친구에게 앞섰어요.`
            : undefined;
      }
    }
    return displayPersonalResult(base);
  }
  function seatBadge(
    user: number,
    viewer: number | undefined,
    f: RankFilter,
  ): RankSeatBadge {
    const can = viewer !== undefined && visible(user, viewer);
    const friend =
      viewer !== undefined && (viewer === user || friends.mutual(viewer, user));
    const {
      rp: _rp,
      highestRp: _high,
      highest,
      ...value
    } = badge(user, f, false);
    return {
      ...value,
      profile: friend ? username(user) : undefined,
      ...(can
        ? {
            highest,
            recent: recentRank(user, { ...f, mode: "ranked", page: 0 })
              .slice(0, 5)
              .map((r) => r.outcome)
              .reverse(),
          }
        : {}),
    };
  }
  function relationSlots(id: number, f: RankFilter) {
    const contacts = friends
      .list(id)
      .filter((p) => p.status === "friend" && visible(p.id, id));
    const data = contacts
      .map((contact) => {
        const summary = pairSummary(id, contact.id, f);
        const rank = summary.win + summary.loss,
          fraction = rank ? summary.win / rank : 0;
        return {
          contact,
          rank,
          fraction,
          last: rank >= 5 ? (pairRows(id, contact.id, f, 1)[0]?.ended ?? 0) : 0,
        };
      })
      .filter((x) => x.rank >= 5);
    const stable = (a: (typeof data)[number], b: (typeof data)[number]) =>
      b.rank - a.rank || b.last - a.last || a.contact.id - b.contact.id;
    const rival = [...data].sort(
      (a, b) =>
        Math.abs(a.fraction - 0.5) - Math.abs(b.fraction - 0.5) || stable(a, b),
    )[0];
    const nemesis = [...data]
      .filter((x) => x.fraction <= 0.35)
      .sort((a, b) => a.fraction - b.fraction || stable(a, b))[0];
    return {
      rival: rival?.contact.username,
      nemesis:
        nemesis && nemesis.contact.id !== rival?.contact.id
          ? nemesis.contact.username
          : undefined,
    };
  }
  function profile(id: number, filter: RankFilter): RankProfile {
    const badgeValue = badge(id, filter),
      xp = xpTotal(id),
      prefs = preferences(id);
    const seasonRows = prepare(
      "SELECT DISTINCT m.season FROM rank_matches m JOIN rank_results r ON r.match_id=m.id WHERE r.user_id=? AND m.status='final' ORDER BY m.season DESC",
    ).all(id);
    const recent = recentRank(id, filter);
    const legacyRow =
      prepare(`SELECT count(*) AS matches, coalesce(sum(r.outcome='win'),0) AS win,
      coalesce(sum(r.outcome='loss'),0) AS loss, coalesce(sum(r.outcome='draw'),0) AS draw
      FROM results r JOIN matches m ON m.id=r.match_id
      WHERE r.user_id=? AND (m.game=? OR (?='world-trip' AND m.game='market'))
         AND NOT EXISTS(SELECT 1 FROM rank_matches ledger WHERE ledger.id=m.id)
         AND NOT EXISTS(SELECT 1 FROM rank_compatibility_marks mark WHERE mark.match_id=m.id)`).get(
        id,
        filter.game,
        filter.game,
      )!;
    const legacy = {
      matches: Number(legacyRow.matches),
      win: Number(legacyRow.win),
      loss: Number(legacyRow.loss),
      draw: Number(legacyRow.draw),
    };
    return {
      rpScale: RP_SCALE,
      username: username(id)!,
      filter,
      badge: badgeValue,
      xp,
      level: 1 + Math.floor(xp / 200),
      stats: stats(id, filter),
      nextRp:
        badgeValue.rp !== undefined ? nextDisplayRp(badgeValue.rp) : undefined,
      recent: recent.slice(0, 10).map(historyRow),
      hasMore: recent.length > 10,
      legacy: legacy.matches ? legacy : undefined,
      title: publicTitle(id),
      achievements: pinnedAchievements(id),
      achievementProgress: milestoneProgress(id),
      preferences: prefs,
      lastGame: lastGame(id),
      seasons: [
        ...new Set([
          seasonKst(Date.now()),
          ...seasonRows.map((r) => String(r.season)),
        ]),
      ],
      rivals: prefs.playful ? relationSlots(id, filter) : undefined,
    };
  }
  function lastGame(id: number) {
    return prepare(
      "SELECT m.game FROM rank_matches m JOIN rank_results r ON r.match_id=m.id WHERE r.user_id=? AND m.status='final' ORDER BY m.ended DESC,m.id DESC LIMIT 1",
    ).get(id)?.game as Id | undefined;
  }
  function rival(
    viewer: number,
    targetName: string,
    filter: RankFilter,
  ): RankRivalProfile | undefined {
    const target = friends.lookup(targetName);
    if (!target || target === viewer || !friends.mutual(viewer, target)) return;
    const show = visible(target, viewer),
      versus = pairSummary(viewer, target, filter);
    const rows = pairRows(viewer, target, filter, 10);
    let story: string | undefined;
    if (preferences(viewer).playful) {
      if (versus.together === 0) story = "첫 맞대결을 앞두고 있어요.";
      else if (versus.together === versus.team)
        story = "아직 같은 팀으로만 만났어요.";
      else if (versus.loss === versus.win + 1)
        story = `이번 판에 이기면 ${versus.loss}승 ${versus.loss}패로 동률!`;
      else if (versus.win === versus.loss && versus.comparable)
        story = "오늘 누가 한 판 앞서갈까요?";
    }
    return {
      rpScale: RP_SCALE,
      username: targetName,
      filter,
      versus,
      story,
      badge: show ? badge(target, filter) : undefined,
      title: show ? publicTitle(target) : undefined,
      level: show ? levelOf(target) : undefined,
      soloWins: show ? stats(target, filter).soloWins : undefined,
      recent: rows.map((r) => ({ ...historyRow(r), pair: r.pair })),
    };
  }
  function standings(viewer: number, f: RankFilter): RankStanding[] {
    const contacts = [
      { id: viewer, username: username(viewer)! },
      ...friends
        .list(viewer)
        .filter((p) => p.status === "friend" && visible(p.id, viewer)),
    ];
    const rows = contacts
      .map((p) => ({ ...p, badge: badge(p.id, f) }))
      .sort(
        (a, b) =>
          (b.badge.rp ?? -Infinity) - (a.badge.rp ?? -Infinity) || a.id - b.id,
      );
    const myRp = rows.find((p) => p.id === viewer)?.badge.rp;
    let rank = 0,
      prev: number | undefined;
    return rows.map((r, i) => {
      const { rp } = r.badge;
      if (rp !== undefined && rp !== prev) rank = i + 1;
      prev = rp;
      return {
        rpScale: RP_SCALE,
        username: r.username,
        badge: r.badge,
        me: r.id === viewer,
        position: rp === undefined ? undefined : rank,
        difference:
          rp !== undefined && myRp !== undefined ? rp - myRp : undefined,
      };
    });
  }
  return {
    begin,
    stage,
    finishStaged,
    personal,
    seatBadge,
    profile,
    rival,
    standings,
    lastGame,
    preferences,
    setPreferences,
    heartbeat,
    voidMatch: (id: string, reason: string, at = Date.now()) =>
      tx(() => voidInternal(id, reason, at)),
    stop: () =>
      tx(() => {
        for (const row of prepare(
          "SELECT id FROM rank_matches WHERE owner=? AND status='started'",
        ).all(owner))
          voidInternal(
            String(row.id),
            "경기 서버가 종료되어 정산되지 않았어요.",
            Date.now(),
          );
        prepare("DELETE FROM rank_instances WHERE id=?").run(owner);
      }),
  };
}
