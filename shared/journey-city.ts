import { journeyCityPosition } from "./journey-city-spatial.ts";

export const JOURNEY_START = "START";
export const JOURNEY_END = "J7-C02";
export type JourneyLane = "A" | "B";
export type JourneyRoad = "start" | JourneyLane | "C";
export type JourneyEffectTag =
  "event" | "salary" | "stop" | "retire" | "spouse" | "baby" | "twins" | "shop";
export type JourneyCell = {
  id: string;
  segment: number;
  lane: JourneyRoad;
  index: number;
  label: string;
  next: string[];
  position: { x: number; y: number; z: number };
  effects: JourneyEffectTag[];
};
type Road = {
  label: string;
  description: string;
  cells: string[];
  cash: number;
  risk?: string;
};
export type JourneyFork = {
  at: string;
  segment: number;
  stop: string;
  A: Road;
  B: Road;
  common: string[];
};
export const JOURNEY_COSTS = {
  start: 2000,
  tuition: 700,
  workSalary: 400,
  collegeSalary: 700,
  dispatch: 300,
  school: 100,
  raise: 100,
  independent: 100,
  wedding: 200,
  raising: 150,
  twins: 200,
  workBonus: 500,
  business: 400,
  businessReturn: 1400,
  invest: 500,
  depositReturn: 600,
  fundHigh: 1000,
  fundLow: 200,
  stroll: 550,
  studioBonus: 100,
  visit: 100,
  repair: 300,
  loanUnit: 100,
  loanRepay: 110,
  childRetirement: 400,
  eventRetirement: 50,
  firstArrival: 300,
  arrivalStep: 100,
} as const;
const k = JOURNEY_COSTS;
const definitions = [
  [
    6,
    10,
    6,
    "첫 출근 광장",
    ["바로 취업", "3번째 칸에서 첫 월급. 매번 400만 원.", 0],
    ["대학가", "광장에 도착하면 졸업. 전문직과 급여 700만 원.", -k.tuition],
  ],
  [
    6,
    8,
    6,
    "약속의 다리",
    ["현장 파견", "파견비 300만 원을 받아요.", k.dispatch],
    ["야간 수업", "역량 +2. 다음 정차부터 급여 +100만 원.", -k.school],
  ],
  [
    6,
    7,
    6,
    "주택 박람회",
    ["혼자 살기", "독립 지원금 100만 원과 개인 여행 기회.", k.independent],
    ["결혼식장", "예식장을 지나면 배우자가 함께 타요.", -k.wedding],
  ],
  [
    7,
    8,
    6,
    "창업 시장",
    ["동네 작업실", "역량 +1. 첫 작업실은 공통길에 가게를 열어요.", 0],
    [
      "가족 공원",
      "3번째 칸에서 아이 탑승. 7번째 칸에 멈추면 쌍둥이 선택. 자녀마다 은퇴 때 400만 원.",
      -k.raising,
    ],
  ],
  [
    6,
    9,
    6,
    "자산 관리소",
    ["직장 유지", "재직 보너스 500만 원을 받아요.", k.workBonus],
    [
      "창업 거리",
      "다음 정차: 50% 확률로 1,400만 원 회수. 역량 2 이상이면 60%. 실패하면 0원.",
      -k.business,
    ],
  ],
  [
    6,
    8,
    6,
    "바다 전망대",
    [
      "정기 예금",
      "500만 원을 예치해 전망대에서 600만 원을 받아요. 현금이 부족하면 거래 없이 통과.",
      -k.invest,
    ],
    [
      "지역 펀드",
      "전망대에서 각각 50% 확률로 1,000만 원 또는 200만 원을 회수해요. 빌려서 투자할 수 없어요.",
      -k.invest,
    ],
  ],
  [
    4,
    11,
    2,
    "등대 마을",
    ["은퇴 산책로", "은퇴할 때 550만 원을 받아요.", 0],
    [
      "마지막 프로젝트",
      "6번째 칸에서 급여를 한 번 더 받아요. 비용이 큰 사건이 나올 수 있어요.",
      0,
    ],
  ],
] as const;
const route = (j: number, l: JourneyRoad, n: number) =>
  Array.from(
    { length: n },
    (_, i) => `J${j}-${l}${String(i + 1).padStart(2, "0")}`,
  );
export const JOURNEY_FORKS: JourneyFork[] = definitions.map(
  ([a, b, c, _, A, B], i) => {
    const segment = i + 1;
    const common = route(segment, "C", c);
    const road = (
      lane: JourneyLane,
      n: number,
      [label, description, cash]: readonly [string, string, number],
    ): Road => ({ label, description, cash, cells: route(segment, lane, n) });
    return {
      at: i === 0 ? JOURNEY_START : `J${i}-C06`,
      segment,
      stop: common.at(-1)!,
      A: road("A", a, A),
      B: road("B", b, B),
      common,
    };
  },
);
const terrain: Record<string, [string, JourneyEffectTag]> = {
  "J1-A03": ["첫 급여", "salary"],
  "J3-B03": ["예식장", "spouse"],
  "J4-B03": ["아기가 태어났어요", "baby"],
  "J4-B07": ["쌍둥이 소식", "twins"],
  "J4-C02": ["동네 가게", "shop"],
  "J7-B06": ["마지막 급여", "salary"],
  "J7-B09": ["프로젝트 수리비", "event"],
};
export const JOURNEY_CELLS: Record<string, JourneyCell> = {
  [JOURNEY_START]: {
    id: JOURNEY_START,
    segment: 0,
    lane: "start",
    index: 0,
    label: "출발역",
    next: ["J1-A01", "J1-B01"],
    position: journeyCityPosition(0, "start", 0),
    effects: [],
  },
};
for (const [i, fork] of JOURNEY_FORKS.entries()) {
  for (const lane of ["A", "B", "C"] as const) {
    const cells = lane === "C" ? fork.common : fork[lane].cells;
    for (const [n, id] of cells.entries()) {
      const index = n + 1,
        segment = fork.segment,
        place = terrain[id];
      const effects: JourneyEffectTag[] = [];
      if (place) effects.push(place[1]);
      if (
        !place &&
        ((lane === "C" && (index === 1 || (index === 4 && segment < 7))) ||
          (lane !== "C" && index % 2 === 0))
      )
        effects.push("event");
      if (lane === "C" && index === 3 && segment < 7) effects.push("salary");
      if (id === fork.stop) effects.push(segment < 7 ? "stop" : "retire");
      const next = cells[n + 1]
        ? [cells[n + 1]]
        : lane !== "C"
          ? [fork.common[0]]
          : segment < 7
            ? JOURNEY_FORKS[i + 1].at === id
              ? [
                  JOURNEY_FORKS[i + 1].A.cells[0],
                  JOURNEY_FORKS[i + 1].B.cells[0],
                ]
              : []
            : [];
      const label =
        place?.[0] ??
        (id === fork.stop
          ? definitions[i][3]
          : effects.includes("salary")
            ? "급여"
            : effects.includes("event")
              ? "사건 카드"
              : lane === "C"
                ? "공통 도로"
                : fork[lane].label);
      JOURNEY_CELLS[id] = {
        id,
        segment,
        lane,
        index,
        label,
        next,
        position: journeyCityPosition(segment, lane, index),
        effects,
      };
    }
  }
}
export type JourneyPassenger = {
  id: string;
  role: "driver" | "spouse" | "child";
  seat: number;
  eventId: string;
};
export type JourneySettlement = {
  childCount?: number;
  childBonus?: number;
  eventCount?: number;
  eventBonus?: number;
  arrivalOrder?: number;
  arrivalBonus?: number;
  cash: number;
  homeSale: number;
  bonus: number;
  debt: number;
  net: number;
};
export type JourneyCityPlayer = {
  seat: number;
  position: string;
  cash: number;
  salary: number;
  skill: number;
  memory: number;
  job?: { id: string; title: string };
  home?: { id: string; title: string; sale: readonly [number, number] };
  passengers: JourneyPassenger[];
  carSeats: 4 | 6;
  retired: boolean;
  handCount: number;
  branchHistory: { segment: number; lane: JourneyLane }[];
  settlement?: JourneySettlement;
  representative?: { title: string; cell: string }[];
};
export type JourneyCityCard = {
  id: string;
  owner: number;
  definitionId: string;
  title: string;
  description: string;
  kind: "job" | "home" | "investment" | "event" | "keepsake";
  zone: "table" | "hand" | "album";
  status: "active" | "stored" | "applied" | "closed" | "used";
  acquiredTurn: number;
  cell: string;
  choice?: string;
  amount?: number;
  /** Earned retirement-only value, never already-paid cash. */
  retirementValue?: number;
  useKey?: string;
};
export type JourneyPending = {
  kind:
    | "path"
    | "job"
    | "job-reveal"
    | "home"
    | "event"
    | "event-draw"
    | "twins"
    | "shop"
    | "repair";
  cell: string;
  actor: number;
  title: string;
  detail?: string;
  options: {
    id: string;
    key: string;
    label: string;
    detail?: string;
    cash?: number;
    skill?: number;
    memory?: number;
    loan?: number;
    repay?: number;
    blocked?: boolean;
    /** Only face-up house options need face art before confirmation. */
    homeSale?: readonly [number, number];
  }[];
};
export type JourneyMovement = {
  continuation?: boolean;
  offset?: number;
  rollId?: number;
  id: number;
  actor: number;
  roll: number;
  from: string;
  path: string[];
  cues: {
    id: string;
    cell: string;
    step: number;
    kind: "salary" | "board" | "stop" | "retire";
    amount?: number;
    passenger?: JourneyPassenger;
  }[];
};
/** Public, already-applied outcomes only. Never includes held card identities or debt. */
export type JourneyReceipt = {
  id: number;
  actor: number;
  movementId?: number;
  title: string;
  lines: string[];
  cash: number;
  retirementValue?: number;
  skill: number;
  memory: number;
  cell: string;
};
export type JourneyCheckpoint = {
  id: string;
  actor: number;
  key: string;
  remaining: number;
  deadline: number;
  receipt: JourneyReceipt;
};
export type JourneyCityView = {
  checkpoint?: JourneyCheckpoint;
  version: 2;
  receipts?: JourneyReceipt[];
  players: JourneyCityPlayer[];
  cards: JourneyCityCard[];
  debt?: number;
  pending?: JourneyPending;
  movement?: JourneyMovement;
  shop?: { owner: number; cell: string };
};
