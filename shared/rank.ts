import type { Id } from "./games.ts";

export type RankRpScale = "table5-rp150.1";

export type RankMode = "normal" | "ranked";
export type RankDivision = "solo" | "team";
export type RankTierKey =
  | "unplaced"
  | "bronze"
  | "silver"
  | "gold"
  | "platinum"
  | "diamond"
  | "master"
  | "grandmaster";
export type RankShape = "ordered" | "winnerOnly" | "lastOnly";
export type RankOwnOutcome = "win" | "loss" | "draw" | "survived";
export type RankPairOutcome = "win" | "loss" | "draw" | "unknown" | "team";
export type RankFinishSeat = {
  seat: number;
  outcome: RankOwnOutcome;
  rank: number | null;
  forfeit?: boolean;
  sharedWin?: boolean;
  proof?: string[];
};
export type RankCanonical = {
  shape: RankShape;
  units: { group: number; rank: number | null; seats: number[] }[];
  results: RankFinishSeat[];
};
export type RankBadge = {
  /** Public RP scale; absent only on immutable legacy/internal receipts. */
  rpScale?: RankRpScale;
  tier: RankTierKey;
  label: string;
  placed: number;
  placementGoal: 5;
  rp?: number;
  highest?: string;
  highestRp?: number;
};
export type RankSeatBadge = Omit<RankBadge, "rp" | "highestRp"> & {
  recent?: RankOwnOutcome[];
  profile?: string;
};
export type RankRoom = {
  mode: RankMode;
  division: RankDivision;
  seasonId: string;
  eligible: boolean;
  reason?: string;
  ready: boolean[];
  seats: (RankSeatBadge | null)[];
  matchId?: string;
  settling?: boolean;
};
export type RankVersus = {
  win: number;
  loss: number;
  draw: number;
  unknown: number;
  team: number;
  together: number;
  comparable: number;
  recent: ("win" | "loss" | "draw")[];
};
export type RankTitle = { id: string; title: string; unlockedAt?: number };
export type RankPersonalResult = {
  /** Public RP scale; absent only on immutable legacy/internal receipts. */
  rpScale?: RankRpScale;
  matchId: string;
  game: Id;
  seasonId: string;
  division: RankDivision;
  mode: RankMode;
  outcome: RankOwnOutcome;
  rank: number | null;
  sharedWin?: boolean;
  endedAt: number;
  seats: number;
  before?: RankBadge;
  after?: RankBadge;
  delta?: number;
  xp: number;
  nextRp?: number;
  achievements: RankTitle[];
  rival?: {
    username: string;
    displayName?: string;
    before: RankVersus;
    after: RankVersus;
    story?: string;
  };
};
export type RankFilter = {
  game: Id;
  division: RankDivision;
  seasonId: string;
  mode: RankMode | "all";
  seats?: number;
  page: number;
};
export type RankHistory = {
  /** Public RP scale; absent only on immutable legacy/internal receipts. */
  rpScale?: RankRpScale;
  matchId: string;
  game: Id;
  endedAt: number;
  mode: RankMode;
  division: RankDivision;
  seats: number;
  outcome: RankOwnOutcome;
  rank: number | null;
  forfeit?: boolean;
  sharedWin?: boolean;
  delta?: number;
};
export type RankStatistics = {
  matches: number;
  win: number;
  draw: number;
  loss: number;
  survived: number;
  soloWins: number;
  sharedWins: number;
  rankedPositions: number;
  averageRank: number | null;
};
export type RankPreferences = {
  friendsVisible: boolean;
  playful: boolean;
  titleId: string | null;
};
export type RankProfile = {
  /** Public RP scale; absent only on immutable legacy/internal receipts. */
  rpScale?: RankRpScale;
  username: string;
  filter: RankFilter;
  badge: RankBadge;
  level: number;
  xp: number;
  nextRp?: number;
  stats: RankStatistics;
  recent: RankHistory[];
  hasMore: boolean;
  legacy?: { matches: number; win: number; loss: number; draw: number };
  title: RankTitle | null;
  achievements: RankTitle[];
  achievementProgress?: Record<string, number>;
  preferences: RankPreferences;
  lastGame?: Id;
  seasons: string[];
  rivals?: { rival?: string; nemesis?: string };
};
export type RankRivalProfile = {
  /** Public RP scale; absent only on immutable legacy/internal receipts. */
  rpScale?: RankRpScale;
  username: string;
  filter: RankFilter;
  versus: RankVersus;
  story?: string;
  badge?: RankBadge;
  level?: number;
  title?: RankTitle | null;
  soloWins?: number;
  recent: (RankHistory & { pair: RankPairOutcome })[];
};
export type RankStanding = {
  /** Public RP scale; absent only on immutable legacy/internal receipts. */
  rpScale?: RankRpScale;
  username: string;
  badge: RankBadge;
  position?: number;
  difference?: number;
  me: boolean;
};
