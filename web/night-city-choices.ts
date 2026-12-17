import type { Move } from "../shared/games.ts";
import { nightSpaces, type NightHistory, type NightMarketView } from "../shared/night-market.ts";

export type NightCity = Extract<(typeof nightSpaces)[number], { kind: "city" }>;
export type CityDeal = {
  id: string;
  mode: "purchase" | "build";
  city: NightCity;
  accept?: Move;
  skip?: Move;
};
export const cityKeyOf = (move: Move) => move.key.split("@", 1)[0];

export function currentCityDeal(
  view: NightMarketView,
  turn: number,
  sitter: number,
  moves: readonly Move[],
): CityDeal | undefined {
  if (turn !== sitter || (view.phase !== "purchase" && view.phase !== "build"))
    return;
  const city = nightSpaces[view.landed ?? -1];
  if (city?.kind !== "city") return;
  const accept = moves.find((move) =>
    cityKeyOf(move) === (view.phase === "purchase" ? "marketBuy" : "marketBuild"),
  );
  const skip = moves.find((move) => cityKeyOf(move) === "marketSkip");
  if (!skip && !accept) return;
  return {
    id: [view.round, turn, view.movement?.id, view.phase, city.id].join(":"),
    mode: view.phase,
    city,
    accept,
    skip,
  };
}

export function airportCredit(view: NightMarketView): NightHistory | undefined {
  const move = view.movement;
  if (move?.kind !== "dice" || !move.path.includes(0)) return;
  return view.history.find((receipt) =>
    receipt.id > move.id && receipt.kind === "airport" &&
    receipt.city === 0 && receipt.from === undefined &&
    receipt.to === move.actor && (receipt.amount ?? 0) > 0,
  );
}
