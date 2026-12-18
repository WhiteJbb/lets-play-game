import { closeSync, mkdirSync, openSync } from "node:fs";
import { dirname } from "node:path";
import { avatarSchema, avatarStore } from "./avatars.ts";
import { rankStore } from "./rank-store.ts";
import { rankSchema, rankSettlementSchema } from "./rank-schema.ts";
import type { RankCanonical } from "../shared/rank.ts";
import { friendStore, friendSchema } from "./friend-store.ts";
import { DatabaseSync } from "node:sqlite";
import type { Counts, Outcome, Profile, Role } from "../shared/account.ts";
import { gameId, type Id } from "../shared/games.ts";

const revisions = [
  `
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    created_at INTEGER NOT NULL
  ) STRICT;

  CREATE TABLE sessions (
    key TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX sessions_expiry ON sessions(expires_at);

  CREATE TABLE matches (
    id TEXT PRIMARY KEY,
    game TEXT NOT NULL,
    ended_at INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE results (
    match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    outcome TEXT NOT NULL CHECK(outcome IN ('win', 'draw', 'loss')),
    PRIMARY KEY(match_id, user_id)
  ) STRICT;
  CREATE INDEX results_user ON results(user_id, match_id, outcome);
`,
  `
  ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'player'
    CHECK(role IN ('player', 'admin'));
  CREATE UNIQUE INDEX users_single_admin ON users(role) WHERE role = 'admin';
`,
  friendSchema,
  rankSchema,
  avatarSchema,
  rankSettlementSchema,
  `CREATE TABLE IF NOT EXISTS account_nicknames (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, display_name TEXT NOT NULL) STRICT;`,
];

export type MatchRecord = {
  id: string;
  game: Id;
  endedAt: number;
  players: { userId: number; outcome: Outcome }[];
};
export type User = { id: number; username: string; role: Role };
type ExistingAdminResult = "already" | "occupied" | "another-admin";
export type BootstrapResult = ExistingAdminResult | "created";

export function openDatabase(path: string) {
  if (path !== ":memory:") {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    closeSync(openSync(path, "a", 0o600));
  }
  const db = new DatabaseSync(path, { timeout: 2000 });
  function transaction<T>(run: () => T): T {
    db.exec("BEGIN IMMEDIATE");
    try {
      const value = run();
      db.exec("COMMIT");
      return value;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  try {
    db.exec(
      "PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;",
    );
    transaction(() => {
      const ver = db.prepare("PRAGMA user_version").get()!
        .user_version as number;
      if (ver > revisions.length)
        throw new Error("지원하지 않는 최신 DB 버전입니다.");
      for (let i = ver; i < revisions.length; i++) {
        db.exec(revisions[i]);
        db.exec("PRAGMA user_version = " + (i + 1));
      }
    });
  } catch (error) {
    db.close();
    throw error;
  }

  const create = db.prepare(
    "INSERT INTO users(username, password, created_at) VALUES (?, ?, ?) ON CONFLICT(username) DO NOTHING RETURNING id, username, role",
  );
  const find = db.prepare(
    "SELECT id, username, role, password FROM users WHERE username = ?",
  );
  const existingAdmin = db.prepare(
    "SELECT username FROM users WHERE role = 'admin'",
  );
  const insertAdmin = db.prepare(
    "INSERT INTO users(username, password, created_at, role) VALUES (?, ?, ?, 'admin')",
  );
  function adminStatus(username: string): ExistingAdminResult | "available" {
    const admin = existingAdmin.get();
    if (admin) return admin.username === username ? "already" : "another-admin";
    return find.get(username) ? "occupied" : "available";
  }
  const sessionUser = db.prepare(`
    SELECT u.id, u.username, u.role FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.key = ? AND s.expires_at > ?
  `);
  const deleteSession = db.prepare("DELETE FROM sessions WHERE key = ?");
  const insertSession = db.prepare("INSERT INTO sessions VALUES (?, ?, ?)");
  const sweepSessions = db.prepare(
    "DELETE FROM sessions WHERE expires_at <= ?",
  );
  const addMatch = db.prepare(
    "INSERT INTO matches VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING",
  );
  const addResult = db.prepare("INSERT INTO results VALUES (?, ?, ?)");
  const counts = db.prepare(`
    SELECT m.game, r.outcome, COUNT(*) AS count
    FROM results r JOIN matches m ON m.id = r.match_id
    WHERE r.user_id = ? GROUP BY m.game, r.outcome
  `);
  const history = db.prepare(`
    SELECT m.game, r.outcome, m.ended_at AS endedAt
    FROM results r JOIN matches m ON m.id = r.match_id
    WHERE r.user_id = ? ORDER BY m.ended_at DESC, m.id DESC LIMIT 12
  `);
  const empty = (): Counts => ({ win: 0, draw: 0, loss: 0 });

  const friends = friendStore(db);
  const rank = rankStore(db, transaction, friends);
  function recordInside(match: MatchRecord) {
    if (
      !match.players.length ||
      !addMatch.run(match.id, match.game, match.endedAt).changes
    )
      return;
    for (const p of match.players) addResult.run(match.id, p.userId, p.outcome);
  }
  const displayName = (user: User): string => (db.prepare("SELECT display_name FROM account_nicknames WHERE user_id=?").get(user.id)?.display_name as string | undefined) ?? user.username;
  return {
    displayName,
    setDisplayName(id: number, name: string) {
      db.prepare("INSERT INTO account_nicknames VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET display_name=excluded.display_name").run(id, name);
    },
    friends,
    avatars: avatarStore(db),
    rank,
    stageRank: rank.stage,
    finishRank: (id: string) => rank.finishStaged(id, recordInside),
    settleRank(match: MatchRecord, official: RankCanonical) {
      rank.stage(match, official);
      rank.finishStaged(match.id, recordInside);
    },
    recoverRankResults(live?: ReadonlySet<string>) {
      let failed = 0;
      for (const row of db
        .prepare(
          "SELECT match_id FROM rank_settlement_queue ORDER BY ended,match_id",
        )
        .all()) {
        if (live?.has(String(row.match_id))) continue;
        try {
          rank.finishStaged(String(row.match_id), recordInside);
        } catch {
          failed++;
        } // Keep the row; never void or discard evidence.
      }
      return failed;
    },
    adminStatus,
    bootstrapAdmin(username: string, password: string): BootstrapResult {
      return transaction(() => {
        const status = adminStatus(username);
        if (status !== "available") return status;
        insertAdmin.run(username, password, Date.now());
        return "created";
      });
    },
    createUser: (username: string, password: string) =>
      create.get(username, password, Date.now()) as User | undefined,
    findUser: (username: string) =>
      find.get(username) as (User & { password: string }) | undefined,
    getSession: (key: string | undefined) =>
      key ? (sessionUser.get(key, Date.now()) as User | undefined) : undefined,
    rotateSession(
      key: string,
      id: number,
      expiresAt: number,
      oldKey: string | undefined,
    ) {
      transaction(() => {
        if (oldKey) deleteSession.run(oldKey);
        insertSession.run(key, id, expiresAt);
      });
    },
    removeSession: (key: string | undefined) => {
      if (key) deleteSession.run(key);
    },
    clearExpired: () => sweepSessions.run(Date.now()),
    recordUnrankedCompatibility(
      match: MatchRecord,
      kind: "practice" | "untracked",
    ) {
      if (!match.players.length) return;
      transaction(() => {
        recordInside(match);
        db.prepare(
          "INSERT OR IGNORE INTO rank_compatibility_marks(match_id,kind) VALUES(?,?)",
        ).run(match.id, kind);
      });
    },
    record(match: MatchRecord) {
      transaction(() => recordInside(match));
    },
    profile(user: User): Profile {
      const stats = empty();
      const byGame: Profile["byGame"] = {};
      for (const row of counts.all(user.id)) {
        const game = gameId(row.game),
          outcome = row.outcome as Outcome,
          n = row.count as number;
        if (game) (byGame[game] ??= empty())[outcome] += n;
        stats[outcome] += n;
      }
      return {
        username: user.username,
        displayName: displayName(user),
        role: user.role,
        stats,
        byGame,
        recent: history.all(user.id).flatMap((row) => {
          const game = gameId(row.game);
          return game
            ? [
                {
                  game,
                  outcome: row.outcome as Outcome,
                  endedAt: row.endedAt as number,
                },
              ]
            : [];
        }),
      };
    },
    close: () => db.close(),
  };
}

export type Database = ReturnType<typeof openDatabase>;
