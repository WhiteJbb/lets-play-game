import { JourneyCity } from "../server/journey-city.ts";
import {
  JOURNEY_CELLS,
  JOURNEY_FORKS,
  JOURNEY_START,
} from "../shared/journey-city.ts";

const runs = Number(process.argv[2] ?? 2000);
if (!Number.isSafeInteger(runs) || runs < 1)
  throw new Error("Positive game count required");
let seed = 0xca842e3d;
const random = (min: number, max: number) => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return min + Math.floor((seed / 2 ** 32) * (max - min));
};
const trials = 100000;
let steps = 0;
for (let i = 0; i < trials; i++) {
  let cell = JOURNEY_CELLS[JOURNEY_START];
  for (const fork of JOURNEY_FORKS) {
    const path = [...fork[random(0, 2) ? "A" : "B"].cells, ...fork.common];
    let cursor = 0;
    while (cursor < path.length) {
      cursor = Math.min(path.length, cursor + random(1, 11));
      steps++;
    }
    cell = JOURNEY_CELLS[path[cursor - 1]];
  }
  if (!cell.effects.includes("retire")) throw new Error("Incomplete movement");
}
const cohort = () => ({
  seats: 0,
  wins: 0,
  ties: 0,
  roll: 0,
  loans: 0,
  net: 0,
  projectSeats: 0,
  projectWins: 0,
});
const totals = { A: cohort(), B: cohort() };
for (let run = 0; run < runs; run++) {
  const g = new JourneyCity(["솔", "별", "모카", "민트"], { random });
  const rolls = [0, 0, 0, 0];
  let actions = 0;
  while (!g.result) {
    const p = g.players[g.turn];
    const moves = g.legal();
    const armed =
      moves[0].key === "journeyPath:A" && p.branchHistory.length === 0;
    const move = armed
      ? moves[(g.turn + run) % 2]
      : moves[0].key === "journeyRoll" && random(0, 10) < 9
        ? moves[0]
        : moves[random(0, moves.length)];
    if (move.key === "journeyRoll") rolls[g.turn]++;
    if (++actions > 1500 || !g.act(g.turn, move.key))
      throw new Error("A bot could not complete a legal turn");
  }
  const best = Math.max(...g.players.map((p) => p.settlement!.net));
  const count = g.players.filter((p) => p.settlement!.net === best).length;
  for (const p of g.players) {
    const c = totals[p.branchHistory[0].lane],
      winner = p.settlement!.net === best;
    c.seats++;
    c.wins += Number(winner);
    c.ties += Number(winner && count > 1);
    c.roll += rolls[p.seat];
    c.loans += Number(p.debt > 0);
    c.net += p.settlement!.net;
    if (p.branchHistory[6].lane === "B") {
      c.projectSeats++;
      c.projectWins += Number(winner);
    }
  }
}
const ratio = (n: number, base: number) => +(n / base).toFixed(4);
console.log(
  JSON.stringify(
    {
      movementOnly: { trials, averageRolls: steps / trials },
      fourSeatGames: runs,
      tracks: Object.fromEntries(
        Object.entries(totals).map(([lane, c]) => [
          lane,
          {
            players: c.seats,
            winnerShare: ratio(c.wins, c.seats),
            includedTies: c.ties,
            loans: ratio(c.loans, c.seats),
            averageRolls: ratio(c.roll, c.seats),
            netAverage: ratio(c.net, c.seats),
            projectWinnerShare: ratio(c.projectWins, c.projectSeats),
          },
        ]),
      ),
    },
    null,
    2,
  ),
);
