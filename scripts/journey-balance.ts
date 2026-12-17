import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { JourneyCity } from "../server/journey-city.ts";
import type { JourneyCityView } from "../shared/journey-city.ts";

type Game = Pick<
  JourneyCity,
  "turn" | "result" | "players" | "legal" | "act" | "view"
>;
type Constructor = new (
  names: string[],
  controls: { random: (min: number, max: number) => number },
) => Game;
const trials = Math.max(1, Number(process.argv[3]) || 2400);
const firstSeed = Math.max(1, Number(process.argv[4]) || 1);
const baselinePath = process.argv[2];
if (!baselinePath)
  throw new Error(
    "Usage: node scripts/journey-balance.ts /path/to/baseline-checkout [trials] [firstSeed]",
  );
const { JourneyCity: Original } = (await import(
  pathToFileURL(resolve(baselinePath, "server/journey-city.ts")).href
)) as { JourneyCity: Constructor };
function rand(initialSeed: number) {
  let state = initialSeed;
  return (min: number, max: number) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return min + Math.floor((state / 4294967296) * (max - min));
  };
}
function offer(player: number, game: Game) {
  return game.view(player).journeyCity as JourneyCityView;
}
function simulate(Engine: Constructor) {
  const counts = {
    work: { samples: 0, total: 0, win: 0, amounts: [] as number[] },
    college: { samples: 0, total: 0, win: 0, amounts: [] as number[] },
  };
  let gap = 0,
    gap2 = 0,
    tie = 0;
  for (let seed = firstSeed; seed < firstSeed + trials; seed++) {
    const engine = new Engine(["A", "B", "C", "D"], {
      random: rand(seed + 106729),
    });
    const decision = rand(seed ^ 0x1240d9aa);
    const track = [0, 1, 2, 3].map((seat) =>
      (seat + seed) % 4 < 2 ? "work" : "college",
    );
    for (let n = 0; !engine.result && n < 4500; n++) {
      const seat = engine.turn,
        person = engine.players[seat];
      const options = engine.legal();
      if (!options.length) throw new Error(`No legal action in game ${seed}`);
      let key: string | undefined;
      if (person.position === "START" && !person.branchHistory.length)
        key = options.find(
          (o) =>
            o.key === "journeyPath:" + (track[seat] === "work" ? "A" : "B"),
        )?.key;
      // Apply the same transparent budget policy to both editions; normal
      // house purchases aren't assumed to exploit the old automatic loan.
      if (
        person.position === "J3-C06" &&
        options.some((o) => o.key === "journeyPick:skip")
      ) {
        const list = offer(seat, engine).pending?.options ?? [];
        key =
          list
            .filter(
              (o) =>
                o.cash !== undefined && -o.cash <= person.cash && !o.blocked,
            )
            .sort((a, b) => (b.cash ?? 0) - (a.cash ?? 0))[0]?.key ??
          "journeyPick:skip";
      }
      if (!key) {
        const viable = options.filter((o) => o.key !== "journeyPick:later");
        key = (viable.length ? viable : options)[
          decision(0, viable.length || options.length)
        ].key;
      }
      if (!engine.act(seat, key))
        throw new Error(`Rejected legal action ${key}`);
    }
    if (!engine.result || engine.players.some((p) => !p.settlement))
      throw new Error("A simulated match couldn't finish");
    const net = engine.players.map((p) => p.settlement!.net);
    const high = Math.max(...net);
    const champions = net
      .map((value, seat) => (value === high ? track[seat] : null))
      .filter(Boolean);
    tie += Number(champions.length > 1);
    const diff =
      (champions.filter((side) => side === "college").length -
        champions.filter((side) => side === "work").length) /
      2;
    gap += diff;
    gap2 += diff * diff;
    net.forEach((value, i) => {
      const tally = counts[track[i]];
      tally.samples++;
      tally.total += value;
      tally.amounts.push(value);
      tally.win += Number(value === high);
    });
  }
  const interval =
    1.96 * Math.sqrt((gap2 / trials - (gap / trials) ** 2) / trials);
  return Object.fromEntries([
    ...Object.entries(counts).map(
      ([group, { samples, total, win, amounts }]) => {
        amounts.sort((a, b) => a - b);
        return [
          group,
          {
            samples,
            meanNet: +(total / samples).toFixed(1),
            medianNet:
              (amounts[Math.floor((samples - 1) / 2)] +
                amounts[Math.ceil((samples - 1) / 2)]) /
              2,
            lower10Net: amounts[Math.floor((samples - 1) * 0.1)],
            upper90Net: amounts[Math.floor((samples - 1) * 0.9)],
            winnerSharePercent: +((100 * win) / samples).toFixed(2),
          },
        ];
      },
    ),
    [
      "collegeMinusWork",
      {
        percentagePoints: +((100 * gap) / trials).toFixed(2),
        ci95: [
          +(100 * (gap / trials - interval)).toFixed(2),
          +(100 * (gap / trials + interval)).toFixed(2),
        ],
      },
    ],
    ["sharedFirstMatches", tie],
  ]);
}
console.log(
  JSON.stringify(
    {
      trialsPerEdition: trials,
      firstSeed,
      base: simulate(Original),
      proposed: simulate(JourneyCity),
    },
    null,
    2,
  ),
);
