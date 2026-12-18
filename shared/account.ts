import type { Id } from "./games.ts";

export const outcomes = ["win", "draw", "loss"] as const;
export type Outcome = (typeof outcomes)[number];
export const outcomeLabels: Record<Outcome, string> = {
  win: "승",
  draw: "무",
  loss: "패",
};
export const rewards: Record<Outcome, number> = { win: 12, draw: 8, loss: 5 };
export const tiers = [
  { name: "브론즈", xp: 0 },
  { name: "실버", xp: 50 },
  { name: "골드", xp: 150 },
  { name: "플래티넘", xp: 350 },
  { name: "다이아", xp: 700 },
] as const;
export type Counts = Record<Outcome, number>;
export type Role = "player" | "admin";
export type Profile = {
  username: string;
  displayName: string;
  role: Role;
  stats: Counts;
  byGame: Partial<Record<Id, Counts>>;
  recent: { game: Id; outcome: Outcome; endedAt: number }[];
};
export type AccountResponse = {
  enabled: boolean;
  registrationOpen: boolean;
  profile: Profile | null;
  avatar: string | null;
};
export const xpTotal = (stats: Counts) =>
  outcomes.reduce(
    (total, result) => total + stats[result] * rewards[result],
    0,
  );
