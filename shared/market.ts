export const MARKET_ROUNDS = 8,
  MARKET_START = 300,
  MARKET_PASS = 60;
export const marketTiers = ["기본 점포", "가판대", "상점", "랜드마크"] as const;
type Plot = {
  kind: "plot";
  name: string;
  district: number;
  price: number;
  rent: number;
  icon: string;
};
type Landmark = {
  kind: "start" | "grant" | "fee" | "park";
  name: string;
  amount: number;
  icon: string;
};
export const marketTiles: readonly (Plot | Landmark)[] = [
  { kind: "start", name: "골목 입구", amount: 60, icon: "gate" },
  {
    kind: "plot",
    name: "빵 굽는 길",
    district: 0,
    price: 52,
    rent: 9,
    icon: "bread",
  },
  {
    kind: "plot",
    name: "종이문구",
    district: 0,
    price: 61,
    rent: 11,
    icon: "paper",
  },
  { kind: "grant", name: "주말 장터", amount: 34, icon: "fair" },
  {
    kind: "plot",
    name: "목공 소품길",
    district: 0,
    price: 69,
    rent: 12,
    icon: "wood",
  },
  {
    kind: "plot",
    name: "우물 찻집",
    district: 1,
    price: 74,
    rent: 14,
    icon: "tea",
  },
  { kind: "fee", name: "가로등 정비", amount: 24, icon: "lamp" },
  {
    kind: "plot",
    name: "라디오 골목",
    district: 1,
    price: 81,
    rent: 16,
    icon: "radio",
  },
  { kind: "park", name: "느티 쉼터", amount: 0, icon: "tree" },
  {
    kind: "plot",
    name: "필름 사진관",
    district: 2,
    price: 85,
    rent: 17,
    icon: "photo",
  },
  { kind: "grant", name: "동네 축제", amount: 27, icon: "fair" },
  {
    kind: "plot",
    name: "레코드 다락",
    district: 2,
    price: 92,
    rent: 19,
    icon: "record",
  },
  { kind: "fee", name: "우수관 점검", amount: 31, icon: "rain" },
  {
    kind: "plot",
    name: "새벽 화원",
    district: 3,
    price: 100,
    rent: 21,
    icon: "plant",
  },
  {
    kind: "plot",
    name: "별빛 극장",
    district: 3,
    price: 105,
    rent: 23,
    icon: "film",
  },
  {
    kind: "plot",
    name: "옥상 책방",
    district: 3,
    price: 112,
    rent: 25,
    icon: "book",
  },
];
export const marketDistricts = [
  "공방길",
  "우물길",
  "문화길",
  "옥상길",
] as const;
export const marketMultipliers = [1, 2, 3, 5] as const;
export const marketUpgrade = [24, 38, 54] as const;
export type MarketTitle = { owner: number; tier: number };
export type MarketView = {
  round: number;
  rounds: number;
  phase: "roll" | "resolve";
  positions: number[];
  wallets: number[];
  worth: number[];
  titles: (MarketTitle | null)[];
  face?: number;
  landed?: number;
};
