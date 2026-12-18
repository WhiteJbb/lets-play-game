import {
  nightRoutes,
  nightRules,
  nightSpaces,
  won,
  type NightHistory,
  type NightMarketView,
} from "../shared/night-market.ts";

export type ConfirmedPayment = NightHistory & { amount: number };

export const confirmedPayment = (row: NightHistory): row is ConfirmedPayment =>
  typeof row.amount === "number" && row.amount > 0 &&
  (row.from !== undefined || row.to !== undefined);

export function paymentReason(row: Pick<NightHistory, "kind" | "city">) {
  const city = row.city === undefined ? undefined : nightSpaces[row.city]?.name;
  switch (row.kind) {
    case "rent": return city ? city + " 통행료" : "도시 통행료";
    case "airport": return "출발 공항 보너스";
    case "expo": return "국제 박람회 지원금";
    case "takeover": return city ? city + " 인수 대금" : "도시 인수 대금";
    case "purchase": return city ? city + " 토지 매입" : "토지 매입";
    case "build": return city ? city + " 건설비" : "건설비";
    case "sale": return city ? city + " 매각 대금" : "도시 매각 대금";
    case "auction": return city ? city + " 경매 낙찰" : "경매 낙찰";
    case "card": return "여행 카드";
    default: return "입출금";
  }
}

export function paymentDirection(row: Pick<NightHistory, "from" | "to">, viewer: number, names: readonly string[]) {
  function party(seat: number | undefined) {
    return seat === undefined ? "은행" : seat === viewer ? "나" : (names[seat] ?? "다른 참가자");
  }
  return { from: party(row.from), to: party(row.to), sign: row.to === viewer ? "+" : row.from === viewer ? "−" : "" };
}

export function worldLedger(rows: readonly NightHistory[], viewer: number, table: boolean) {
  return rows.filter((row): row is ConfirmedPayment =>
    confirmedPayment(row) && (table || row.from === viewer || row.to === viewer),
  );
}

/** Ignore payment rows before the last real move. A pending transfer choice
 * must not present the last turn's arrival as this turn's destination. */
export function lastWorldArrival(view: NightMarketView) {
  const move = view.movement;
  if (!move || view.phase === "transfer") return;
  const tile = nightSpaces[move.to];
  if (!tile) return;
  const payments = view.history.filter((entry): entry is ConfirmedPayment =>
    entry.id > move.id && confirmedPayment(entry),
  );
  return { move, tile, payments };
}

export function nightTurnPrompt(
  view: NightMarketView,
  turn: number,
  mine: boolean,
  legalCount: number,
  gameOver: boolean,
  unable = false,
): { title: string; hint?: string } {
  if (gameOver) return {
    title: "최종 정산",
    hint: "현금과 도시 평가액을 합친 금액을 비교해요.",
  };
  const tile = nightSpaces[view.landed ?? view.positions[turn]];
  const place = tile?.name ?? "도착한 도시";
  const dice = view.dice ? view.dice[0] + view.dice[1] : null;
  switch (view.phase) {
    case "purchase":
      return { title: mine ? place + " 토지 매입" : place + " 토지 매입 결정 중",
        hint: mine ? "지금은 땅만 살 수 있어요. 내 말이 다시 도착하면 건물을 지을 수 있어요." : "빈 땅이라 살지, 그대로 지나갈지 고르고 있어요." };
    case "build":
      return { title: mine ? place + " 건설" : place + " 건설 결정 중",
        hint: mine ? "지금 건설하면 이 도시에 도착한 상대에게 더 높은 통행료를 받아요." : "자기 도시에 다시 도착해서 건물을 지을 수 있어요." };
    case "takeover":
      return { title: mine ? place + " 인수할까요?" : place + " 인수 결정 중",
        hint: "통행료는 이미 지급했어요. 인수는 별도 비용이며, 넘겨도 추가 지출은 없어요." };
    case "transfer":
      return { title: mine ? "환승권을 쓸까요?" : "환승권 사용을 고르는 중",
        hint: dice === null ? "환승권 1장으로 주사위 이동을 한 칸 앞이나 뒤로 바꿔요." : "주사위 합은 " + dice + ". 환승권을 쓰면 " + (dice - 1) + "칸 또는 " + (dice + 1) + "칸 이동해요." };
    case "cruise":
      return { title: mine ? "일주선 항로 고르기" : "일주선 항로를 고르는 중",
        hint: "3칸 또는 6칸 앞으로 이동해요. 일주선은 출발 공항을 지나도 보너스가 없어요." };
    case "auction-select":
      return { title: mine ? "경매에 올릴 도시 고르기" : "경매에 올릴 도시를 고르는 중",
        hint: "주인 없는 도시를 한 곳 골라 땅값부터 입찰을 시작해요." };
    case "auction":
      return { title: unable ? "비공개 경매 관전 중" : legalCount ? "비공개 입찰가 정하기" : "다른 입찰을 기다려요",
        hint: "다른 사람의 입찰 금액은 경매가 끝날 때까지 볼 수 없어요." };
    case "liquidate":
      return { title: mine ? "지급할 돈을 마련해요" : "지급할 돈을 마련하는 중",
        hint: "통행료 등이 모자라면 보유 도시를 팔아 현금을 마련할 수 있어요." };
    default:
      return mine ? { title: "주사위를 굴려요", hint: view.round === 1
        ? "나온 두 눈의 합만큼 이동해요. 빈 도시는 사고, 다른 사람의 도시엔 통행료를 내요."
        : undefined } : { title: unable ? "게임을 관전하고 있어요" : "주사위 차례를 기다리는 중", hint: view.round === 1
          ? "도시에 도착한 뒤 그 칸에서 할 수 있는 행동이 나와요."
          : undefined };
  }
}

export function airportTakeaway() {
  return "주사위로 지나거나 멈추면 " + won(nightRules.setup.airportIncome) +
    "을 받아요. 첫 출발, 전용기, 일주선 이동으로는 받지 않아요.";
}

/** A pending purchase can close a route. Do not show a route reward for
 * another player's partner city or build the listed property remotely. */
export function purchaseRentPreview(view: NightMarketView, id: number, seat: number) {
  const city = nightSpaces[id];
  if (city?.kind !== "city") return;
  const route = nightRoutes.find((row) => row.id === city.routeId);
  const otherId = route?.cityIds.find((tile) => tile !== id);
  const partner = otherId === undefined ? undefined : nightSpaces[otherId];
  const completes = otherId !== undefined && !view.titles[id] &&
    view.titles[otherId]?.owner === seat && !view.bankrupt[seat];
  const bonus = nightRules.pairReward.rentBonus;
  return { partner, completes, bonus, rent: city.baseRent + (completes ? bonus : 0) };
}
