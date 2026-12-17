/** World-space X/Z footprint in miniatures, Y in board units (vertical). */
export type CityPoint = { x: number; y: number; z: number };
export type CityLane = "start" | "A" | "B" | "C";
export const CITY_SIZE = { width: 78, depth: 44 } as const;

const gates = [
  [-35.1, 13.2],
  [-12.6, 13.4],
  [8.6, 13.6],
  [31.8, 13.8],
  [29.4, -10.8],
  [8.8, -13.3],
  [-12.6, -13.8],
  [-34.1, -13.9],
] as const;
const lengths = [
  [6, 10, 6],
  [6, 8, 6],
  [6, 7, 6],
  [7, 8, 6],
  [6, 9, 6],
  [6, 8, 6],
  [4, 11, 2],
] as const;
const first = {
  A: [
    [-33.3, 15.0],
    [-31.5, 16.1],
    [-29.5, 16.4],
    [-27.4, 16.1],
    [-25.2, 15.1],
    [-23.4, 13.7],
  ],
  B: [
    [-34.7, 10.7],
    [-33.9, 8.7],
    [-32.4, 7.1],
    [-30.4, 6.5],
    [-28.4, 6.5],
    [-26.5, 7.3],
    [-24.8, 8.2],
    [-23.3, 9.3],
    [-22.3, 10.8],
    [-22.4, 12.1],
  ],
  C: [
    [-21.1, 13.2],
    [-19.4, 13.7],
    [-17.6, 14.1],
    [-16, 14.2],
    [-14.4, 14],
    [-12.6, 13.4],
  ],
} as const;

/** Both pieces and physical terrain read the same bank/relief functions. */
export function cityRiver(x: number) {
  return Math.sin((x + 14) / 13) * 1.48 + Math.sin(x / 6) * 0.48 + 0.8;
}
export function riverHalfWidth(x: number) {
  return 2.45 + (x + 39) * 0.013 + Math.cos(x / 9) * 0.47;
}
const hill = (
  x: number,
  z: number,
  hx: number,
  hz: number,
  w: number,
  d: number,
) => Math.exp(-(((x - hx) / w) ** 2) - ((z - hz) / d) ** 2);
export function journeyCityGround(x: number, z: number) {
  const shore = Math.abs(z - cityRiver(x)) - riverHalfWidth(x);
  const hills =
    hill(x, z, -30, 5.8, 5.1, 3.4) * 0.67 +
    hill(x, z, 20, -17, 9, 5.3) * 0.48 +
    hill(x, z, -10, -18, 8.3, 3.3) * 0.59 +
    hill(x, z, -34.5, -14.5, 4.4, 3.6) * 0.72;
  return 0.025 + hills * Math.max(0, Math.min(1, shore / 1.3));
}

function boardY(x: number, z: number) {
  const bank = Math.abs(z - cityRiver(x)) - riverHalfWidth(x);
  // Roads on the river are real bridge decks, not a new edge in the graph.
  const deck = Math.max(0, 1 - Math.max(0, bank + 0.5) / 2.25);
  return Math.max(journeyCityGround(x, z) + 0.11, 0.16 + deck * 0.78);
}

export function journeyCityPosition(
  segment: number,
  lane: CityLane,
  index: number,
): CityPoint {
  if (lane === "start" || segment === 0) {
    return { x: gates[0][0], y: boardY(...gates[0]), z: gates[0][1] };
  }
  const a = gates[segment - 1],
    b = gates[segment];
  if (!a || !b || !lengths[segment - 1])
    throw new RangeError("Unknown Journey segment " + segment);
  let x: number, z: number;
  if (segment === 1) {
    const p = first[lane][index - 1];
    if (!p)
      throw new RangeError("Unknown first-segment position " + lane + index);
    [x, z] = p;
  } else {
    const [as, bs, cs] = lengths[segment - 1];
    const f =
      lane === "C" ? index / cs : index / (lane === "A" ? as + 1 : bs + 1);
    const merge = segment === 7 ? 0.84 : 0.65;
    const u = lane === "C" ? merge + f * (1 - merge) : f * merge;
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      d = Math.hypot(dx, dz);
    const yaw =
      Math.sin(Math.PI * u) *
      [0, 0.1, 0.9, -1.2, -0.75, 1.1, -1.25, 0.75][segment];
    let bend = Math.sin(Math.PI * f) * (lane === "A" ? 3.9 : -5.15);
    if (lane === "C") bend *= 0.24;
    const lean = bend + yaw;
    x = a[0] + dx * u - (dz / d) * lean;
    z = a[1] + dz * u + (dx / d) * lean;
  }
  return { x, y: boardY(x, z), z };
}

export const CITY_DISTRICTS = [
  { id: "station", segment: 1, label: "출발역", x: -36.3, z: 17.6 },
  { id: "market", segment: 1, label: "시장 골목", x: -28.6, z: 19.5 },
  { id: "campus", segment: 1, label: "언덕 대학가", x: -30.1, z: 3.95 },
  { id: "square", segment: 1, label: "첫 출근 광장", x: -12.6, z: 13.4 },
  { id: "bridge", segment: 2, label: "약속의 다리", x: 8.6, z: 13.6 },
  { id: "homes", segment: 3, label: "주택 박람회", x: 31.8, z: 13.8 },
  { id: "family", segment: 4, label: "가족 공원", x: 32.3, z: 6.15 },
  { id: "foundry", segment: 4, label: "창업 시장", x: 29.4, z: -10.8 },
  { id: "bank", segment: 5, label: "자산 관리소", x: 8.8, z: -13.3 },
  { id: "harbor", segment: 6, label: "바다 전망대", x: -12.6, z: -13.8 },
  { id: "lighthouse", segment: 7, label: "등대 마을", x: -34.1, z: -13.9 },
] as const;

export const JOURNEY_SEAT_COLORS = [
  "#bb553b",
  "#3d7190",
  "#4e775c",
  "#b88b3e",
  "#91628d",
  "#5f747f",
] as const;
