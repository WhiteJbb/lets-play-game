// Version 2 is an independent wire shape. The original market.ts is retained for old boards.
type City = {
  id: number;
  next: number;
  col: number;
  row: number;
  name: string;
  kind: "city";
  price: number;
  baseRent: number;
  routeId: number;
  mapLatLon: readonly [number, number];
  modelsByLevel: readonly [null, string, string, string];
};
type Special = {
  id: number;
  next: number;
  col: number;
  row: number;
  name: string;
  kind: "airport" | "travel_card" | "transfer" | "expo" | "cruise" | "auction";
};
export type NightSpace = City | Special;
export type NightPhase =
  | "roll"
  | "transfer"
  | "purchase"
  | "takeover"
  | "build"
  | "cruise"
  | "auction-select"
  | "auction"
  | "liquidate"
  | "done";
export type NightTitle = { owner: number; level: 0 | 1 | 2 | 3 };
export type NightMovement = {
  id: number;
  from: number;
  to: number;
  path: number[];
  kind: "dice" | "flight" | "cruise";
  dice?: [number, number];
  actor: number;
  reward?: NightArrivalReward;
  bankruptAfter?: boolean;
};
export type NightHistory = {
  id: number;
  kind:
    | "move"
    | "purchase"
    | "takeover"
    | "build"
    | "rent"
    | "airport"
    | "expo"
    | "card"
    | "sale"
    | "auction"
    | "transfer"
    | "bankrupt";
  actor?: number;
  from?: number;
  to?: number;
  amount?: number;
  city?: number;
  level?: number;
  text: string;
  notes?: number[];
};
/** One authoritative receipt per special landing (not an action to claim). */
export type NightArrivalReward = {
  id: number;
  actor: number;
  city: number;
  card?: string;
  paid?: number;
  bankrupt?: boolean;
  pending?: boolean;
  effect: "credit" | "debit" | "transfer" | "transfer-overflow";
  amount: number;
};
export type NightMarketView = {
  version: 2;
  round: number;
  rounds: number;
  phase: NightPhase;
  positions: number[];
  wallets: number[];
  bills: number[];
  worth: number[];
  propertyValue: number[];
  saleValue: number[];
  titles: (NightTitle | null)[];
  rent: number[];
  bankrupt: boolean[];
  transfers: boolean[];
  routes: { id: number; owner: number }[];
  dice?: [number, number];
  landed?: number;
  movement?: NightMovement;
  movements?: NightMovement[];
  arrivalReward?: NightArrivalReward;
  auction?: {
    city: number;
    visitor: number;
    expiresAt: number;
    replied: boolean[];
    ownBid?: number;
  };
  debt?: { payer: number; payee?: number; amount: number };
  takeover?: {
    city: number;
    seller: number;
    level: NightTitle["level"];
    toll: number;
    investment: number;
    cost: number;
    balance: number;
  };
  construction?: {
    city: number;
    level: number;
    name: string;
    cost: number;
    rent: number;
    balance: number;
  };
  history: NightHistory[];
};
export const won = (amount: number) => amount.toLocaleString("ko-KR") + "원";

export const nightSpaces: readonly NightSpace[] = [
  {
    id: 0,
    next: 1,
    col: 0,
    row: 0,
    name: "출발 공항",
    kind: "airport",
  },
  {
    id: 1,
    next: 2,
    col: 1,
    row: 0,
    name: "여행 카드",
    kind: "travel_card",
  },
  {
    id: 2,
    next: 3,
    col: 2,
    row: 0,
    name: "서울",
    kind: "city",
    price: 1200000,
    baseRent: 240000,
    routeId: 2,
    mapLatLon: [37.57, 126.98],
    modelsByLevel: [
      null,
      "한옥 중정 빌라",
      "옥상 정원 호텔",
      "갈라진 은빛 첨탑",
    ],
  },
  {
    id: 3,
    next: 4,
    col: 3,
    row: 0,
    name: "타이베이",
    kind: "city",
    price: 800000,
    baseRent: 160000,
    routeId: 1,
    mapLatLon: [25.03, 121.56],
    modelsByLevel: [
      null,
      "홍등 찻집",
      "유리 아트리움 호텔",
      "대나무 마디 타워",
    ],
  },
  {
    id: 4,
    next: 5,
    col: 4,
    row: 0,
    name: "홍콩",
    kind: "city",
    price: 1400000,
    baseRent: 280000,
    routeId: 4,
    mapLatLon: [22.32, 114.17],
    modelsByLevel: [
      null,
      "네온 상가",
      "항만 쌍둥이 호텔",
      "사선 트러스 마천루",
    ],
  },
  {
    id: 5,
    next: 6,
    col: 5,
    row: 0,
    name: "하노이",
    kind: "city",
    price: 800000,
    baseRent: 160000,
    routeId: 3,
    mapLatLon: [21.03, 105.85],
    modelsByLevel: [null, "좁은 발코니 주택", "호수 회랑 호텔", "연꽃 전망대"],
  },
  {
    id: 6,
    next: 7,
    col: 6,
    row: 0,
    name: "환승권",
    kind: "transfer",
  },
  {
    id: 7,
    next: 8,
    col: 7,
    row: 0,
    name: "방콕",
    kind: "city",
    price: 1000000,
    baseRent: 200000,
    routeId: 1,
    mapLatLon: [13.76, 100.5],
    modelsByLevel: [
      null,
      "수상 목조 빌라",
      "리버사이드 호텔",
      "금빛 나선 타워",
    ],
  },
  {
    id: 8,
    next: 9,
    col: 8,
    row: 0,
    name: "싱가포르",
    kind: "city",
    price: 1400000,
    baseRent: 280000,
    routeId: 5,
    mapLatLon: [1.29, 103.85],
    modelsByLevel: [
      null,
      "열대 정원 주택",
      "공중 정원 호텔",
      "구름다리 전망원",
    ],
  },
  {
    id: 9,
    next: 10,
    col: 9,
    row: 0,
    name: "국제 박람회",
    kind: "expo",
  },
  {
    id: 10,
    next: 11,
    col: 9,
    row: 1,
    name: "자카르타",
    kind: "city",
    price: 1000000,
    baseRent: 200000,
    routeId: 5,
    mapLatLon: [-6.2, 106.82],
    modelsByLevel: [null, "경사지붕 별장", "야자 정원 호텔", "왕관형 기념탑"],
  },
  {
    id: 11,
    next: 12,
    col: 9,
    row: 2,
    name: "시드니",
    kind: "city",
    price: 1200000,
    baseRent: 240000,
    routeId: 4,
    mapLatLon: [-33.87, 151.21],
    modelsByLevel: [null, "부두 창고 카페", "마리나 호텔", "흰 돛 공연장"],
  },
  {
    id: 12,
    next: 13,
    col: 9,
    row: 3,
    name: "여행 카드",
    kind: "travel_card",
  },
  {
    id: 13,
    next: 14,
    col: 9,
    row: 4,
    name: "호놀룰루",
    kind: "city",
    price: 1000000,
    baseRent: 200000,
    routeId: 6,
    mapLatLon: [21.31, -157.86],
    modelsByLevel: [null, "비치 방갈로", "라군 리조트", "파도 모양 전망 호텔"],
  },
  {
    id: 14,
    next: 15,
    col: 9,
    row: 5,
    name: "환승권",
    kind: "transfer",
  },
  {
    id: 15,
    next: 16,
    col: 9,
    row: 6,
    name: "샌프란시스코",
    kind: "city",
    price: 1200000,
    baseRent: 240000,
    routeId: 7,
    mapLatLon: [37.77, -122.42],
    modelsByLevel: [
      null,
      "색색의 경사 주택",
      "벽돌 부티크 호텔",
      "붉은 현수교와 전망대",
    ],
  },
  {
    id: 16,
    next: 17,
    col: 9,
    row: 7,
    name: "세계 일주선",
    kind: "cruise",
  },
  {
    id: 17,
    next: 18,
    col: 8,
    row: 7,
    name: "리우",
    kind: "city",
    price: 800000,
    baseRent: 160000,
    routeId: 6,
    mapLatLon: [-22.91, -43.17],
    modelsByLevel: [
      null,
      "테라스 빌라",
      "곡선 해변 호텔",
      "케이블카와 바위 전망대",
    ],
  },
  {
    id: 18,
    next: 19,
    col: 7,
    row: 7,
    name: "뉴욕",
    kind: "city",
    price: 1400000,
    baseRent: 280000,
    routeId: 2,
    mapLatLon: [40.71, -74.01],
    modelsByLevel: [
      null,
      "갈색 사암 연립주택",
      "아르데코 호텔",
      "계단식 첨탑 마천루",
    ],
  },
  {
    id: 19,
    next: 20,
    col: 6,
    row: 7,
    name: "여행 카드",
    kind: "travel_card",
  },
  {
    id: 20,
    next: 21,
    col: 5,
    row: 7,
    name: "런던",
    kind: "city",
    price: 1400000,
    baseRent: 280000,
    routeId: 8,
    mapLatLon: [51.51, -0.13],
    modelsByLevel: [
      null,
      "붉은 벽돌 타운하우스",
      "시계탑 호텔",
      "유리 파편형 고층 빌딩",
    ],
  },
  {
    id: 21,
    next: 22,
    col: 4,
    row: 7,
    name: "파리",
    kind: "city",
    price: 1400000,
    baseRent: 280000,
    routeId: 3,
    mapLatLon: [48.86, 2.35],
    modelsByLevel: [
      null,
      "다락지붕 석조 주택",
      "곡면 그랜드 호텔",
      "금빛 철골 전망탑",
    ],
  },
  {
    id: 22,
    next: 23,
    col: 3,
    row: 7,
    name: "환승권",
    kind: "transfer",
  },
  {
    id: 23,
    next: 24,
    col: 2,
    row: 7,
    name: "바르셀로나",
    kind: "city",
    price: 1200000,
    baseRent: 240000,
    routeId: 8,
    mapLatLon: [41.39, 2.17],
    modelsByLevel: [
      null,
      "타일 안뜰 주택",
      "물결 발코니 호텔",
      "모자이크 첨탑 군락",
    ],
  },
  {
    id: 24,
    next: 25,
    col: 1,
    row: 7,
    name: "로마",
    kind: "city",
    price: 1200000,
    baseRent: 240000,
    routeId: 9,
    mapLatLon: [41.9, 12.5],
    modelsByLevel: [null, "테라코타 빌라", "아치 회랑 호텔", "타원형 야외극장"],
  },
  {
    id: 25,
    next: 26,
    col: 0,
    row: 7,
    name: "도시 경매장",
    kind: "auction",
  },
  {
    id: 26,
    next: 27,
    col: 0,
    row: 6,
    name: "아테네",
    kind: "city",
    price: 1000000,
    baseRent: 200000,
    routeId: 9,
    mapLatLon: [37.98, 23.73],
    modelsByLevel: [
      null,
      "흰색 지중해 주택",
      "언덕 계단 호텔",
      "대리석 열주 광장",
    ],
  },
  {
    id: 27,
    next: 28,
    col: 0,
    row: 5,
    name: "여행 카드",
    kind: "travel_card",
  },
  {
    id: 28,
    next: 29,
    col: 0,
    row: 4,
    name: "이스탄불",
    kind: "city",
    price: 1000000,
    baseRent: 200000,
    routeId: 7,
    mapLatLon: [41.01, 28.98],
    modelsByLevel: [null, "해협 저택", "청색 돔 호텔", "원뿔 지붕 석탑"],
  },
  {
    id: 29,
    next: 30,
    col: 0,
    row: 3,
    name: "카이로",
    kind: "city",
    price: 800000,
    baseRent: 160000,
    routeId: 10,
    mapLatLon: [30.04, 31.24],
    modelsByLevel: [
      null,
      "사암 중정 주택",
      "나일강 호텔",
      "빛나는 유리 피라미드",
    ],
  },
  {
    id: 30,
    next: 31,
    col: 0,
    row: 2,
    name: "환승권",
    kind: "transfer",
  },
  {
    id: 31,
    next: 0,
    col: 0,
    row: 1,
    name: "케이프타운",
    kind: "city",
    price: 800000,
    baseRent: 160000,
    routeId: 10,
    mapLatLon: [-33.93, 18.42],
    modelsByLevel: [
      null,
      "파스텔 오두막",
      "항구 테라스 호텔",
      "산등성이 전망 타워",
    ],
  },
];
export const nightRoutes = [
  {
    id: 1,
    name: "야시장 여행",
    cityIds: [3, 7],
  },
  {
    id: 2,
    name: "도심 전망대",
    cityIds: [2, 18],
  },
  {
    id: 3,
    name: "미식 산책",
    cityIds: [5, 21],
  },
  {
    id: 4,
    name: "항구의 밤",
    cityIds: [4, 11],
  },
  {
    id: 5,
    name: "적도의 정원",
    cityIds: [8, 10],
  },
  {
    id: 6,
    name: "해변 휴가",
    cityIds: [13, 17],
  },
  {
    id: 7,
    name: "다리 위 산책",
    cityIds: [15, 28],
  },
  {
    id: 8,
    name: "축구 원정",
    cityIds: [20, 23],
  },
  {
    id: 9,
    name: "고대 도시",
    cityIds: [24, 26],
  },
  {
    id: 10,
    name: "아프리카 횡단",
    cityIds: [29, 31],
  },
] as const;
export const nightBills = {
  code: "KRW",
  unit: "원",
  minimumStep: 10000,
  denominations: [10000, 50000, 100000, 500000, 1000000],
  openingCounts: [5, 3, 8, 2, 4],
  symbols: ["돛단배", "비행기", "관람차", "빌딩", "지구본"],
  colors: ["청록", "파랑", "보라", "빨강", "금색"],
  automaticChange: true,
} as const;
export const nightRules = {
  grid: {
    columns: 10,
    rows: 8,
    origin: "top_left",
    order: "clockwise",
  },
  setup: {
    minPlayers: 2,
    maxPlayers: 5,
    cash: 6000000,
    airportIncome: 1200000,
    rounds: {
      "2": 16,
      "3": 14,
      "4": 12,
      "5": 10,
    },
  },
  improvements: [
    {
      level: 1,
      name: "저층 건물",
      cost: 500000,
      extraRent: 200000,
    },
    {
      level: 2,
      name: "호텔",
      cost: 800000,
      extraRent: 350000,
    },
    {
      level: 3,
      name: "랜드마크",
      cost: 1200000,
      extraRent: 650000,
    },
  ],
  endgame: {
    propertyPercent: 80,
    liquidationPercent: 60,
  },
  pairReward: {
    rentBonus: 150000,
  },
  actions: {
    takeover: {
      investmentPercent: 150,
      requiresPaidToll: true,
      preservesBuilding: true,
      allowsDebt: false,
    },
    firstPurchase: {
      level: 0,
      includedBuilding: false,
      buildSameTurn: false,
    },
    build: {
      requiresOwner: true,
      requiresNewLanding: true,
      requiresEarlierAcquisitionTurn: true,
      maxLevelsPerTurn: 1,
      remote: false,
    },
    move: {
      dice: [6, 6],
      extraTurnOnDouble: false,
      returnFlightRounds: [3, 6, 9],
      flightReplacesRoll: true,
      flightToOtherOwnedCityOnly: true,
      bankUnusedFlights: false,
      flightIncome: 0,
    },
    transfer: {
      maxHeld: 1,
      offsetChoices: [-1, 1],
      when: "after_roll_before_move",
    },
    auction: {
      minBidPercent: 100,
      bidStep: 100000,
      seconds: 12,
      initialLevel: 0,
    },
  },
  motionMs: {
    purchase: 400,
    lowRise: 650,
    hotel: 850,
    landmark: 1100,
  },
  specials: {
    expoGrant: 300000,
    cruiseForwardChoices: [3, 6],
    travelDeck: [
      {
        name: "여행 지원금",
        effect: "credit",
        amount: 300000,
      },
      {
        name: "수하물 추가 요금",
        effect: "debit",
        amount: 200000,
      },
      {
        name: "공항 환급금",
        effect: "credit",
        amount: 100000,
      },
      {
        name: "도시 야경 사진전",
        effect: "credit",
        amount: 200000,
      },
      {
        name: "기상 악화",
        effect: "debit",
        amount: 100000,
      },
      {
        name: "무료 환승",
        effect: "transfer",
        amount: 0,
      },
    ],
    transferOverflow: 100000,
  },
} as const;
