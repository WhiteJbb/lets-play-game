/** Additive v4. The v1–v3 account, match, result and friendship tables are untouched. */
export const rankSchema = `
CREATE TABLE IF NOT EXISTS rank_instances(
 id TEXT PRIMARY KEY, heartbeat INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS rank_matches(
 id TEXT PRIMARY KEY, owner TEXT NOT NULL, game TEXT NOT NULL, division TEXT NOT NULL,
 season TEXT NOT NULL, mode TEXT NOT NULL, policy TEXT NOT NULL, lineup TEXT NOT NULL,
 rules TEXT NOT NULL, started INTEGER NOT NULL, ended INTEGER, status TEXT NOT NULL,
 shape TEXT, result_hash TEXT, void_reason TEXT, result_version INTEGER,
 CHECK(status IN ('started','final','void')),
 CHECK(division IN ('solo','team')), CHECK(mode IN ('normal','ranked'))
) STRICT;
CREATE INDEX IF NOT EXISTS rank_matches_owner ON rank_matches(owner,status);
CREATE INDEX IF NOT EXISTS rank_matches_filter ON rank_matches(game,division,season,mode,ended);
CREATE TABLE IF NOT EXISTS rank_locks(
 user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 match_id TEXT NOT NULL REFERENCES rank_matches(id) ON DELETE CASCADE
) STRICT;
CREATE INDEX IF NOT EXISTS rank_locks_match ON rank_locks(match_id);
CREATE TABLE IF NOT EXISTS rank_ladders(
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 game TEXT NOT NULL, division TEXT NOT NULL, season TEXT NOT NULL,
 rp INTEGER NOT NULL, peak INTEGER, played INTEGER NOT NULL, changed INTEGER NOT NULL,
 PRIMARY KEY(user_id,game,division,season)
) STRICT;
CREATE TABLE IF NOT EXISTS rank_results(
 match_id TEXT NOT NULL REFERENCES rank_matches(id),
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 seat INTEGER NOT NULL, group_no INTEGER NOT NULL, rank_no INTEGER, outcome TEXT NOT NULL,
 forfeit INTEGER NOT NULL, shared_win INTEGER NOT NULL, before_rp INTEGER, after_rp INTEGER, before_played INTEGER,
 after_played INTEGER, before_peak INTEGER, after_peak INTEGER, evidence TEXT NOT NULL, personal TEXT NOT NULL,
 PRIMARY KEY(match_id,user_id), UNIQUE(match_id,seat)
) STRICT;
CREATE INDEX IF NOT EXISTS rank_results_user ON rank_results(user_id,match_id);
CREATE TABLE IF NOT EXISTS rank_pairs(
 match_id TEXT NOT NULL REFERENCES rank_matches(id),
 low_user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 high_user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 outcome TEXT NOT NULL, PRIMARY KEY(match_id,low_user,high_user),
 CHECK(low_user < high_user), CHECK(outcome IN ('win','loss','draw','unknown','team'))
) STRICT;
CREATE INDEX IF NOT EXISTS rank_pairs_users ON rank_pairs(low_user,high_user,match_id);
CREATE TABLE IF NOT EXISTS rank_xp(
 match_id TEXT NOT NULL REFERENCES rank_matches(id),
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 day TEXT NOT NULL, xp INTEGER NOT NULL, reason TEXT NOT NULL,
 PRIMARY KEY(match_id,user_id,reason)
) STRICT;
CREATE INDEX IF NOT EXISTS rank_xp_day ON rank_xp(user_id,day);
CREATE TABLE IF NOT EXISTS rank_awards(
 user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 achievement TEXT NOT NULL, match_id TEXT NOT NULL REFERENCES rank_matches(id),
 awarded INTEGER NOT NULL, PRIMARY KEY(user_id,achievement)
) STRICT;
CREATE TABLE IF NOT EXISTS rank_compatibility_marks(
 match_id TEXT PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(kind IN ('practice','untracked'))
) STRICT;
CREATE TABLE IF NOT EXISTS rank_preferences(
 user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 friends_visible INTEGER NOT NULL DEFAULT 1, playful INTEGER NOT NULL DEFAULT 1,
 title TEXT
) STRICT;
`;

// v6 is additive. Do not serialize rooms, nicknames, hands, or session data.
// Compatibility outcomes are positional and use the immutable v4 lineup.
export const rankSettlementSchema = `
CREATE TABLE IF NOT EXISTS rank_settlement_queue(
 match_id TEXT PRIMARY KEY REFERENCES rank_matches(id) ON DELETE CASCADE,
 ended INTEGER NOT NULL, canonical TEXT NOT NULL, outcomes TEXT NOT NULL
) STRICT;
`;
