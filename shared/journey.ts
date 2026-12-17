export const JOURNEY_YEARS = 10;
export const JOURNEY_TUITION = 3;
export const JOURNEY_LAST = 30;
export type JourneyPath = "field" | "study";
export type JourneyAct = "origin" | "travel" | "choice" | "finish";
export type JourneyKind = "work" | "learn" | "memory" | "town" | "rest";
export const journeyKinds: Record<JourneyKind, { name: string; mark: string }> =
  {
    work: { name: "일", mark: "▰" },
    learn: { name: "배움", mark: "◆" },
    memory: { name: "추억", mark: "✦" },
    town: { name: "동네", mark: "●" },
    rest: { name: "쉼", mark: "◌" },
  };
export const journeyChapters = ["첫발", "넓어지는 길", "남겨 둔 것"] as const;
export const journeyStops: JourneyKind[] = [
  "rest",
  "work",
  "learn",
  "town",
  "memory",
  "work",
  "rest",
  "learn",
  "memory",
  "work",
  "town",
  "learn",
  "town",
  "work",
  "memory",
  "rest",
  "learn",
  "memory",
  "work",
  "town",
  "learn",
  "memory",
  "work",
  "town",
  "rest",
  "learn",
  "town",
  "memory",
  "work",
  "learn",
  "rest",
];
export const journeyChapter = (position: number) =>
  position < 11 ? 0 : position < 21 ? 1 : 2;
export type JourneyStat = { funds: number; skill: number; memory: number };
export type JourneyEffect = Partial<JourneyStat> & { promotion?: number };
export type JourneyOption = {
  text: string;
  info?: string;
  effect: JourneyEffect;
  needsSkill?: number;
};
export type JourneyStory = {
  title: string;
  text: string;
  options: readonly JourneyOption[];
};
export type JourneyPlayer = JourneyStat & {
  position: number;
  path?: JourneyPath;
  promotions: number;
  score: number;
  badges: number;
  pay: number;
};
export type JourneyView = {
  year: number;
  phase: JourneyAct;
  people: JourneyPlayer[];
  event?: {
    title: string;
    text: string;
    kind: JourneyKind;
    choices: (JourneyOption & { key: string; blocked?: string })[];
  };
  last?: { actor: number; from: number; to: number; roll: number; pay: number };
};
export function journeyBadgeCount(p: JourneyStat) {
  return Number(p.funds >= 26) + Number(p.skill >= 6) + Number(p.memory >= 6);
}
export function journeyTotal(p: JourneyStat) {
  return p.funds + 2 * p.skill + 2 * p.memory + 3 * journeyBadgeCount(p);
}
