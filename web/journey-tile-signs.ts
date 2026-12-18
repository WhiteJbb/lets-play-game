import {
  JOURNEY_CELLS,
  JOURNEY_START,
  type JourneyCell,
} from "../shared/journey-city.ts";

type Timing = "start" | "pass" | "land" | "stop";
type Strokes = readonly (readonly number[])[];
type Sign = {
  label: string;
  timing: Timing;
  text: string;
  clay: string;
  enamel: string;
  ink: string;
  strokes: Strokes;
};
const house = [
  [3, 11, 12, 3, 21, 11],
  [6, 9, 6, 21, 18, 21, 18, 9],
  [10, 21, 10, 15, 14, 15, 14, 21],
];
export const JOURNEY_SIGNS = {
  start: {
    label: "출발",
    timing: "start",
    text: "출발역에서 첫 진로를 선택해요.",
    clay: "#527463",
    enamel: "#315845",
    ink: "#f3e9c7",
    strokes: [
      [3, 12, 20, 12],
      [13, 5, 20, 12, 13, 19],
    ],
  },
  salary: {
    label: "급여",
    timing: "pass",
    text: "현재 급여를 받아요. 이 칸에 딱 멈추지 않아도 돼요.",
    clay: "#ca9a47",
    enamel: "#9a671a",
    ink: "#fff4cf",
    strokes: [
      [3, 6, 21, 6, 21, 18, 3, 18, 3, 6],
      [8, 9, 9.5, 15, 12, 10, 14.5, 15, 16, 9],
      [7, 12, 17, 12],
    ],
  },
  event: {
    label: "사건 카드",
    timing: "land",
    text: "정확히 멈추면 뒷면 사건 카드를 뽑아요. 통과하면 뽑지 않아요. 완료 사건은 은퇴 때 한 장당 50만 원.",
    clay: "#56758c",
    enamel: "#2c4d67",
    ink: "#eaf5ff",
    strokes: [
      [5, 6, 15, 6, 15, 20, 5, 20, 5, 6],
      [10, 3, 19, 3, 19, 16],
      [8, 10, 12, 10],
      [8, 13, 12, 13],
      [8, 16, 11, 16],
    ],
  },
  repair: {
    label: "수리비",
    timing: "land",
    text: "이 칸에 멈추면 프로젝트 수리비 사건이 발동해요.",
    clay: "#665f86",
    enamel: "#4b4268",
    ink: "#fcf0d9",
    strokes: [
      [12, 3, 22, 20, 2, 20, 12, 3],
      [12, 9, 12, 14],
      [12, 16.5, 12, 17.5],
    ],
  },
  stop: {
    label: "필수 정차",
    timing: "stop",
    text: "남은 이동 칸 수와 상관없이 멈추고 이 구간을 마쳐요.",
    clay: "#a74f43",
    enamel: "#7b3028",
    ink: "#fff0d3",
    strokes: [
      [8, 3, 16, 3, 21, 8, 21, 16, 16, 21, 8, 21, 3, 16, 3, 8, 8, 3],
      [7, 12, 17, 12],
    ],
  },
  house: {
    label: "주택 선택",
    timing: "stop",
    text: "주택 박람회에 반드시 멈춰 집 선택을 진행해요.",
    clay: "#a74f43",
    enamel: "#7b3028",
    ink: "#fff0d3",
    strokes: house,
  },
  spouse: {
    label: "배우자",
    timing: "pass",
    text: "예식장을 지나면 배우자가 차에 타요.",
    clay: "#ae677a",
    enamel: "#76364d",
    ink: "#fff1e2",
    strokes: [
      [
        12, 20, 4, 12, 3, 8, 6, 5, 10, 5, 12, 8, 14, 5, 18, 5, 21, 8, 20, 12,
        12, 20,
      ],
    ],
  },
  baby: {
    label: "아이",
    timing: "pass",
    text: "가족 공원 이 칸을 지나면 아이가 차에 타요.",
    clay: "#ae677a",
    enamel: "#76364d",
    ink: "#fff1e2",
    strokes: [
      [12, 6, 9, 7, 8, 10, 9, 13, 12, 14, 15, 13, 16, 10, 15, 7, 12, 6],
      [5, 20, 6, 17, 8, 16, 16, 16, 18, 17, 19, 20],
    ],
  },
  twins: {
    label: "쌍둥이",
    timing: "land",
    text: "이 칸에 딱 멈추면 쌍둥이를 맞이할지 골라요.",
    clay: "#986289",
    enamel: "#643954",
    ink: "#fff1e2",
    strokes: [
      [7, 6, 4, 8, 4, 11, 7, 13, 10, 11, 10, 8, 7, 6],
      [17, 6, 14, 8, 14, 11, 17, 13, 20, 11, 20, 8, 17, 6],
      [2, 20, 3, 16, 11, 16, 12, 20, 13, 16, 21, 16, 22, 20],
    ],
  },
  shop: {
    label: "동네 가게",
    timing: "land",
    text: "다른 참가자가 운영하는 가게가 있으면 멈췄을 때 방문을 골라요.",
    clay: "#658378",
    enamel: "#365e53",
    ink: "#eaf5ea",
    strokes: [
      [4, 10, 6, 5, 18, 5, 20, 10, 4, 10],
      [6, 10, 6, 20, 18, 20, 18, 10],
      [10, 20, 10, 14, 14, 14, 14, 20],
      [8, 6, 7, 9],
      [12, 6, 12, 9],
      [16, 6, 17, 9],
    ],
  },
  retire: {
    label: "은퇴·도착",
    timing: "stop",
    text: "도착 칸에서 멈추고 자산을 정산해요.",
    clay: "#4d7976",
    enamel: "#285654",
    ink: "#eff4e4",
    strokes: [
      [5, 21, 5, 4, 20, 4, 20, 15, 5, 15],
      [10, 4, 10, 15],
      [15, 4, 15, 15],
      [5, 9.5, 20, 9.5],
    ],
  },
} as const satisfies Record<string, Sign>;
export type JourneySignKind = keyof typeof JOURNEY_SIGNS;
export const JOURNEY_SIGN_TIMING = {
  start: "첫 진로 선택",
  pass: "통과해도 발동",
  land: "멈춤 때만",
  stop: "반드시 정차",
} as const;
export function journeySignKind(
  cell: JourneyCell,
): JourneySignKind | undefined {
  if (cell.id === JOURNEY_START) return "start";
  if (cell.effects.includes("retire")) return "retire";
  if (cell.effects.includes("stop"))
    return cell.id === "J3-C06" ? "house" : "stop";
  for (const kind of [
    "salary",
    "spouse",
    "baby",
    "twins",
    "shop",
    "event",
  ] as const)
    if (cell.effects.includes(kind))
      return cell.id === "J7-B09" && kind === "event" ? "repair" : kind;
}
export const JOURNEY_SIGN_CELLS = Object.values(JOURNEY_CELLS).flatMap(
  (cell) => {
    const kind = journeySignKind(cell);
    return kind ? [{ cell, kind }] : [];
  },
);
