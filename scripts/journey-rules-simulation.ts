/** Fixed-seed, legal-action economy comparison across balanced route policies.
 * Usage: node scripts/journey-rules-simulation.ts [engine.ts] [games-per-count=300] [verified-source-ref]
 * The engine path permits comparing an untouched checkout against the same policy.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { JourneyCity } from "../server/journey-city.ts";
import type { JourneyPending } from "../shared/journey-city.ts";

const enginePath = resolve(
  process.argv[2] ??
    fileURLToPath(new URL("../server/journey-city.ts", import.meta.url)),
);
const runs = Number(process.argv[3] ?? 300);
assert(
  Number.isSafeInteger(runs) && runs > 0,
  "games-per-count must be positive",
);
const { JourneyCity: Engine } = (await import(
  pathToFileURL(enginePath).href
)) as { JourneyCity: typeof JourneyCity };
const git = (...args: string[]) =>
  execFileSync("git", ["-C", dirname(enginePath), ...args], {
    encoding: "utf8",
  }).trim();
const checkoutSHA = git("rev-parse", "HEAD");
const { JOURNEY_COSTS: costs } = (await import(
  pathToFileURL(resolve(dirname(enginePath), "../shared/journey-city.ts")).href
)) as { JOURNEY_COSTS: Record<string, number> };
const sourceBlobs = Object.fromEntries(
  [
    "server/journey-city.ts",
    "shared/journey-city.ts",
    "shared/journey-content.ts",
  ].map((path) => [
    path,
    git("hash-object", resolve(dirname(enginePath), "..", path)),
  ]),
);
const sourceSHA = process.argv[4]
  ? git("rev-parse", process.argv[4])
  : checkoutSHA;
if (process.argv[4]) {
  for (const [path, sha] of Object.entries(sourceBlobs))
    assert.equal(
      sha,
      git("rev-parse", `${sourceSHA}:${path}`),
      `Source ref does not match ${path}`,
    );
}

type Policy = {
  id: string;
  career: "work" | "college";
  family: "solo" | "family";
  risk: "steady" | "venture";
  finish: "early" | "project";
};
const policies: Policy[] = [];
for (const career of ["work", "college"] as const)
  for (const family of ["solo", "family"] as const)
    for (const risk of ["steady", "venture"] as const)
      for (const finish of ["early", "project"] as const)
        policies.push({
          id: [career, family, risk, finish].join("/"),
          career,
          family,
          risk,
          finish,
        });

type Option = JourneyPending["options"][number];
function choose(
  g: JourneyCity,
  policy: Policy,
  view: ReturnType<JourneyCity["view"]>,
) {
  const legal = view.moves.map((m) => m.key);
  assert(legal.length, "no public legal actions");
  if (legal[0].startsWith("journeyContinue:")) return legal[0];
  if (legal.includes("journeyRoll")) return "journeyRoll";
  const p = g.players[g.turn];
  const pending = view.journeyCity!.pending;
  if (!pending) return legal[0];
  const options = pending.options.filter(
    (o) => !o.blocked && legal.includes(o.key),
  );
  if (pending.kind === "path") {
    const segment = p.branchHistory.length + 1;
    const lane = [
      policy.career === "college" ? "B" : "A",
      "B",
      policy.family === "family" ? "B" : "A",
      policy.family === "family" ? "B" : "A",
      policy.risk === "venture" ? "B" : "A",
      policy.risk === "venture" ? "B" : "A",
      policy.finish === "project" ? "B" : "A",
    ][segment - 1];
    assert(lane, `unknown path segment ${segment}`);
    return legal.includes(`journeyPath:${lane}`)
      ? `journeyPath:${lane}`
      : legal[0];
  }
  if (pending.kind === "home") {
    const homes = options.filter(
      (o) => o.homeSale && p.cash + (o.cash ?? 0) >= 900,
    );
    const profit = (o: Option) =>
      ((o.homeSale?.[0] ?? 0) + (o.homeSale?.[1] ?? 0)) / 2 + (o.cash ?? 0);
    homes.sort((a, b) => profit(b) - profit(a));
    return (homes[0] ?? options.find((o) => !o.homeSale))?.key ?? legal[0];
  }
  if (pending.kind === "twins")
    return (
      options.find(
        (o) => o.id === (policy.family === "family" ? "welcome" : "keep"),
      ) ??
      options.find((o) => o.id !== "welcome") ??
      options[0]
    ).key;
  if (pending.kind === "repair")
    return options.find((o) => o.id === "use")?.key ?? legal[0];
  const score = (o: Option) =>
    (o.cash ?? 0) + 50 * (o.skill ?? 0) + 20 * (o.memory ?? 0);
  if (pending.kind === "event")
    return [...options].sort((a, b) => score(b) - score(a))[0]?.key ?? legal[0];
  return legal[0];
}
function rng(initial: number) {
  let state = initial >>> 0;
  return (min: number, max: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return min + Math.floor((state / 2 ** 32) * (max - min));
  };
}
const cohort = () => ({
  players: 0,
  winWeight: 0,
  ties: 0,
  net: 0,
  rolls: 0,
  loans: 0,
  children: 0,
  events: 0,
  actions: 0,
  childBonus: 0,
  eventBonus: 0,
  arrivalBonus: 0,
  creditedEvents: 0,
});
type Cohort = ReturnType<typeof cohort>;
const groups: Record<string, Cohort> = {};
const byCount: Record<string, Record<string, Cohort>> = {};
function bump(
  group: Record<string, Cohort>,
  id: string,
  p: JourneyCity["players"][number],
  win: number,
  tie: boolean,
  rolls: number,
  actions: number,
) {
  const c = (group[id] ??= cohort());
  c.players++;
  c.winWeight += win;
  c.ties += Number(tie);
  c.net += p.settlement!.net;
  c.rolls += rolls;
  c.loans += Number(p.debt > 0);
  c.children += p.passengers.filter((r) => r.role === "child").length;
  c.events += p.cards.filter((card) => card.kind === "event").length;
  c.actions += actions;
  c.childBonus += p.settlement!.childBonus ?? 0;
  c.eventBonus += p.settlement!.eventBonus ?? 0;
  c.arrivalBonus += p.settlement!.arrivalBonus ?? 0;
  c.creditedEvents += p.settlement!.eventCount ?? 0;
}
const round = (n: number) => Number(n.toFixed(4));
function summarize(c: Cohort) {
  return {
    players: c.players,
    winShare: round(c.winWeight / c.players),
    drawShare: round(c.ties / c.players),
    averageNet: round(c.net / c.players),
    averageRolls: round(c.rolls / c.players),
    debtShare: round(c.loans / c.players),
    averageChildren: round(c.children / c.players),
    averageEventCards: round(c.events / c.players),
    averageActions: round(c.actions / c.players),
    averageChildBonus: round(c.childBonus / c.players),
    averageEventBonus: round(c.eventBonus / c.players),
    averageArrivalBonus: round(c.arrivalBonus / c.players),
    averageCreditedEvents: round(c.creditedEvents / c.players),
  };
}
const results: Record<
  string,
  {
    games: number;
    drawGames: number;
    maxActions: number;
    averageActions: number;
    groups: Record<string, ReturnType<typeof summarize>>;
  }
> = {};
let totalActions = 0,
  maxActions = 0,
  drawGames = 0;
for (const seats of [2, 4, 6]) {
  const countGroups = (byCount[seats] = {});
  let countActions = 0,
    countMax = 0,
    countDraws = 0;
  for (let run = 0; run < runs; run++) {
    // Each consecutive block of 16 games exposes every policy once in every seat.
    // Offsets separate policies at the same table; alternate high/low bits broadly.
    const assignment = Array.from(
      { length: seats },
      (_, seat) => policies[(run + seat * 5 + Math.floor(run / 16) * 3) % 16],
    );
    const seed =
      (0xca842e3d ^
        Math.imul(seats, 0x9e3779b9) ^
        Math.imul(run + 1, 0x85ebca6b)) >>>
      0;
    const g = new Engine(
      Array.from({ length: seats }, (_, i) => `P${i + 1}`),
      { random: rng(seed), now: () => 1000 },
    );
    const rolls = Array(seats).fill(0) as number[],
      perSeatActions = Array(seats).fill(0) as number[];
    let actions = 0;
    while (!g.result) {
      const seat = g.turn;
      const key = choose(g, assignment[seat], g.view(seat));
      if (key === "journeyRoll") rolls[seat]++;
      perSeatActions[seat]++;
      assert(++actions <= 2200, `action bound exceeded: ${seats}/${run}`);
      assert(g.act(seat, key), `illegal action: ${key} ${seats}/${run}`);
    }
    assert(g.players.every((p) => p.retired && p.settlement));
    for (const p of g.players) {
      const r = p.settlement!;
      const children = p.passengers.filter((r) => r.role === "child").length;
      const events = p.cards.filter(
        (c) =>
          c.kind === "event" && c.status === "applied" && c.zone === "album",
      ).length;
      assert.equal(
        r.net,
        r.cash +
          r.homeSale +
          r.bonus +
          (r.childBonus ?? 0) +
          (r.eventBonus ?? 0) +
          (r.arrivalBonus ?? 0) -
          r.debt,
      );
      if (r.childCount !== undefined) {
        assert.equal(r.childCount, children);
        assert.equal(r.childBonus, children * costs.childRetirement);
      }
      if (r.eventCount !== undefined) {
        assert.equal(r.eventCount, events);
        assert.equal(r.eventBonus, events * costs.eventRetirement);
      }
      if (r.arrivalOrder !== undefined)
        assert.equal(
          r.arrivalBonus,
          Math.max(
            0,
            costs.firstArrival - (r.arrivalOrder - 1) * costs.arrivalStep,
          ),
        );
    }
    if (g.players[0].settlement!.arrivalOrder !== undefined)
      assert.deepEqual(
        g.players.map((p) => p.settlement!.arrivalOrder!).sort((a, b) => a - b),
        Array.from({ length: seats }, (_, i) => i + 1),
      );
    const best = Math.max(...g.players.map((p) => p.settlement!.net));
    const winners = g.players.filter((p) => p.settlement!.net === best).length;
    countActions += actions;
    countMax = Math.max(countMax, actions);
    countDraws += Number(winners > 1);
    for (const p of g.players) {
      const policy = assignment[p.seat],
        win = p.settlement!.net === best ? 1 / winners : 0,
        tie = win > 0 && winners > 1;
      for (const id of [
        "all",
        policy.id,
        policy.career,
        policy.family,
        policy.risk,
        policy.finish,
        `seat-${p.seat + 1}`,
      ])
        for (const group of [groups, countGroups])
          bump(group, id, p, win, tie, rolls[p.seat], perSeatActions[p.seat]);
    }
  }
  results[seats] = {
    games: runs,
    drawGames: countDraws,
    maxActions: countMax,
    averageActions: round(countActions / runs),
    groups: Object.fromEntries(
      Object.entries(countGroups).map(([id, c]) => [id, summarize(c)]),
    ),
  };
  totalActions += countActions;
  maxActions = Math.max(maxActions, countMax);
  drawGames += countDraws;
}
console.log(
  JSON.stringify(
    {
      sourceSHA,
      sourceBlobs,
      sourceMatchesCommit: Object.entries(sourceBlobs).every(
        ([path, sha]) => sha === git("rev-parse", `${sourceSHA}:${path}`),
      ),
      games: runs * 3,
      drawGames,
      maxActions,
      averageActions: round(totalActions / (runs * 3)),
      groups: Object.fromEntries(
        Object.entries(groups).map(([id, c]) => [id, summarize(c)]),
      ),
      byPlayerCount: results,
    },
    null,
    2,
  ),
);
