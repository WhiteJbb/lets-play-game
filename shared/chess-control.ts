export const chessClocks = {
  unlimited: { label: "시간 제한 없음", minutes: 0, increment: 0 },
  "3+2": { label: "3분 · 매 수 +2초", minutes: 3, increment: 2 },
  "5+0": { label: "5분", minutes: 5, increment: 0 },
  "10+0": { label: "10분", minutes: 10, increment: 0 },
  "15+10": { label: "15분 · 매 수 +10초", minutes: 15, increment: 10 },
} as const;
export type ChessClock = keyof typeof chessClocks;
export const isChessClock = (value: unknown): value is ChessClock =>
  typeof value === "string" && Object.hasOwn(chessClocks, value);
export type ChessControl = {
  preset: ChessClock;
  remaining: [number, number];
  running?: number;
  offer?: { seat: number; key: number };
};
