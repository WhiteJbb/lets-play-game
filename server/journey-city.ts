import { Game, action, uniformInt } from "./core.ts";
import type { Table } from "../shared/games.ts";
import {
  JOURNEY_CELLS,
  JOURNEY_COSTS as cost,
  JOURNEY_FORKS,
  JOURNEY_START,
  type JourneyCell,
  type JourneyCityCard,
  type JourneyCityPlayer,
  type JourneyCityView,
  type JourneyLane,
  type JourneyMovement,
  type JourneyPassenger,
  type JourneyPending,
  type JourneyReceipt,
  type JourneyCheckpoint,
} from "../shared/journey-city.ts";
import {
  JOURNEY_EVENTS,
  JOURNEY_JOBS,
  JOURNEY_HOMES,
  JOURNEY_TEST_JOBS,
  JOURNEY_TEST_HOMES,
  JOURNEY_TEST_EVENTS,
  type JourneyCondition,
  type JourneyEffect,
  type JourneyEvent,
  type JourneyHome,
  type JourneyJob,
} from "../shared/journey-content.ts";

type PrivateCard = Omit<JourneyCityCard, "useKey"> & {
  ability?: "repair" | "career";
  recommendedJobs?: string[];
};
type Place = { data: JourneyHome; card: PrivateCard };
type Work = { data: JourneyJob; card: PrivateCard };
type Investment = { type: "business" | "deposit" | "fund"; card: PrivateCard };
type Player = JourneyCityPlayer & {
  debt: number;
  cards: PrivateCard[];
  maidenSalary: boolean;
  lived: Set<string>;
  work?: Work;
  place?: Place;
  track?: "work" | "college";
  raise: number;
  nextRaise: number;
  investment?: Investment;
  bonus: number;
  lastEvent?: string;
};
type Option = JourneyPending["options"][number] & { run: () => void };
type Pending = Omit<JourneyPending, "options"> & { options: Option[] };
type Controls = {
  random?: (min: number, max: number) => number;
  events?: readonly JourneyEvent[];
  starter?: boolean;
  /** Rule-only legacy fixtures can disable presentation checkpoints. Production defaults on. */
  checkpoints?: boolean;
  now?: () => number;
};
const format = new Intl.NumberFormat("ko-KR");
const n = (value: number) => format.format(value);

export class JourneyCity extends Game {
  readonly players: Player[];
  private turnId = 1;
  private readonly checkpoints: boolean;
  private readonly now: () => number;
  private checkpoint?: JourneyCheckpoint;
  private drawDeadline?: number;
  private checkpointKeepsChoice = false;
  private journey?: {
    remaining: number;
    roll: number;
    id: number;
    offset: number;
  };
  private interrupted = false;
  private ending = false;

  private receipts: JourneyReceipt[] = [];
  private serial = 0;
  private pending?: Pending;
  private movement?: JourneyMovement;
  private shop?: { owner: number; cell: string };
  private readonly rnd: NonNullable<Controls["random"]>;
  private readonly events: readonly JourneyEvent[];
  private deck: JourneyEvent[] = [];
  private readonly starter: boolean;

  constructor(names: string[], controls: Controls = {}) {
    super(names);
    if (names.length < 2 || names.length > 6)
      throw new RangeError("Journey supports 2–6 seats");
    this.rnd = controls.random ?? uniformInt;
    this.checkpoints = controls.checkpoints !== false;
    this.now = controls.now ?? Date.now;
    this.starter = !!controls.starter;
    this.events =
      controls.events ?? (this.starter ? JOURNEY_TEST_EVENTS : JOURNEY_EVENTS);
    this.deck = [...this.events];
    this.players = names.map((_, seat) => ({
      seat,
      position: JOURNEY_START,
      cash: cost.start,
      salary: 0,
      skill: 0,
      memory: 0,
      passengers: [
        { id: `J-P${seat}-D`, role: "driver", seat: 0, eventId: JOURNEY_START },
      ],
      carSeats: 4,
      retired: false,
      handCount: 0,
      branchHistory: [],
      debt: 0,
      cards: [],
      maidenSalary: true,
      lived: new Set(),
      raise: 0,
      nextRaise: 0,
      bonus: 0,
    }));
    this.showFork(this.players[0], 1);
  }

  private rand(min: number, max: number) {
    const value = this.rnd(min, max);
    if (!Number.isInteger(value) || value < min || value >= max)
      throw new RangeError("Journey server RNG returned out-of-range value");
    return value;
  }
  private id(kind: string) {
    return `J-${kind}-${++this.serial}`;
  }
  override seatFinished(seat: number) {
    return (
      this.players[seat]?.retired === true && this.checkpoint?.actor !== seat
    );
  }
  private active() {
    return this.players[this.turn];
  }
  private loan(p: Player, amount: number) {
    const loan = Math.max(
      0,
      Math.ceil((amount - p.cash) / cost.loanUnit) * cost.loanUnit,
    );
    return loan ? { loan, repay: (loan / cost.loanUnit) * cost.loanRepay } : {};
  }
  private money(p: Player, amount: number) {
    const borrowed = this.loan(p, -amount).loan ?? 0;
    p.debt += borrowed;
    p.cash += borrowed + amount;
  }
  private record(
    p: Player,
    title: string,
    description: string,
    kind: JourneyCityCard["kind"],
    opts: Partial<
      Pick<
        PrivateCard,
        "zone" | "status" | "choice" | "amount" | "ability" | "definitionId"
      >
    > = {},
  ) {
    const card: PrivateCard = {
      id: this.id("C"),
      owner: p.seat,
      definitionId: `keepsake:${title}`,
      title,
      description,
      kind,
      acquiredTurn: this.turnId,
      cell: p.position,
      zone: "album",
      status: "applied",
      ...opts,
    };
    p.cards.push(card);
    return card;
  }
  private endTurn() {
    if (this.checkpoints) {
      this.ending = true;
      return;
    }
    this.finishTurn();
  }
  private finishTurn() {
    this.journey = undefined;

    if (this.players.every((p) => p.retired)) {
      const best = Math.max(...this.players.map((p) => p.settlement!.net));
      const winners = this.players.filter((p) => p.settlement!.net === best);
      const names = winners.map((p) => this.names[p.seat]).join(" · ");
      this.conclude(
        this.players.map((p) => (p.settlement!.net === best ? "win" : "loss")),
        names + (winners.length > 1 ? " 공동 우승!" : " 우승!"),
      );
      return;
    }
    this.pending = undefined;
    for (let delta = 1; delta <= this.n; delta++) {
      const seat = (this.turn + delta) % this.n;
      if (this.players[seat].retired) continue;
      this.turn = seat;
      this.turnId++;
      const p = this.active();
      if (p.position === JOURNEY_START && !p.branchHistory.length)
        this.showFork(p, 1);
      return;
    }
  }
  private choice(
    p: Player,
    kind: JourneyPending["kind"],
    title: string,
    options: Option[],
    detail?: string,
  ) {
    this.pending = {
      kind,
      cell: p.position,
      actor: p.seat,
      title,
      detail,
      options,
    };
  }
  private pick(
    id: string,
    label: string,
    run: () => void,
    extras: Partial<Omit<Option, "id" | "label" | "run" | "key">> = {},
  ): Option {
    return { id, key: "journeyPick:" + id, label, run, ...extras };
  }
  private showFork(p: Player, segment: number) {
    const fork = JOURNEY_FORKS[segment - 1];
    this.choice(
      p,
      "path",
      JOURNEY_CELLS[p.position].label,
      (["A", "B"] as const).map((lane) => {
        const road = fork[lane];
        const noInvestment = segment === 6 && p.cash < cost.invest;
        const amount = noInvestment && lane === "A" ? 0 : road.cash;
        return {
          id: lane,
          key: "journeyPath:" + lane,
          label: road.label,
          detail: noInvestment
            ? lane === "A"
              ? "예치할 현금이 부족해 거래 없이 통과해요."
              : "투자하려면 현금 500만 원이 필요해요."
            : road.description,
          cash: amount,
          skill:
            segment === 2 && lane === "B"
              ? 2
              : segment === 4 && lane === "A"
                ? 1
                : undefined,
          blocked: noInvestment && lane === "B",
          ...(!noInvestment && segment !== 6 ? this.loan(p, -amount) : {}),
          run: () => this.chooseFork(p, segment, lane, amount),
        };
      }),
    );
  }
  private chooseFork(p: Player, j: number, lane: JourneyLane, amount: number) {
    this.money(p, amount);
    p.branchHistory.push({ segment: j, lane });
    if (j === 1) {
      p.track = lane === "A" ? "work" : "college";
      p.salary = lane === "A" ? cost.workSalary : 0;
      this.pending = undefined;
      return;
    }
    if (j === 2 && lane === "B") {
      p.skill += 2;
      p.nextRaise = cost.raise;
    }
    if (j === 4 && lane === "A") {
      p.skill++;
      if (!this.shop) {
        this.shop = { owner: p.seat, cell: "J4-C02" };
        this.record(
          p,
          "동네 작업실",
          "공통길에 내 가게를 열었어요.",
          "keepsake",
        );
      } else {
        this.money(p, cost.studioBonus);
        this.record(p, "작업실 외주", "일감을 소개받았어요.", "keepsake", {
          amount: cost.studioBonus,
        });
      }
    }
    if ((j === 5 && lane === "B") || (j === 6 && amount < 0)) {
      const type = j === 5 ? "business" : lane === "A" ? "deposit" : "fund";
      const title =
        type === "business"
          ? "창업 투자"
          : type === "deposit"
            ? "정기 예금"
            : "지역 펀드";
      p.investment = {
        type,
        card: this.record(
          p,
          title,
          JOURNEY_FORKS[j - 1][lane].description,
          "investment",
          { definitionId: type, zone: "table", status: "active", amount },
        ),
      };
    }
    if (j === 7 && lane === "A") p.bonus = cost.stroll;
    this.endTurn();
  }
  private allowed(
    p: Player,
    cond?: JourneyCondition,
    segment = JOURNEY_CELLS[p.position].segment,
  ) {
    return (
      !cond ||
      ((!cond.segments || cond.segments.includes(segment)) &&
        (!cond.jobTags ||
          cond.jobTags.some((tag) => p.work?.data.tags.includes(tag))) &&
        (cond.spouse === undefined ||
          cond.spouse === p.passengers.some((r) => r.role === "spouse")) &&
        (cond.children === undefined ||
          p.passengers.filter((r) => r.role === "child").length >=
            cond.children) &&
        (cond.home === undefined || cond.home === !!p.place) &&
        p.skill >= (cond.skill ?? 0) &&
        p.memory >= (cond.memory ?? 0))
    );
  }
  private eligibleJob(p: Player, job: JourneyJob) {
    return (
      job.track === p.track &&
      p.skill >= (job.requires?.skill ?? 0) &&
      p.memory >= (job.requires?.memory ?? 0) &&
      JOURNEY_CELLS[p.position].segment >= (job.requires?.segment ?? 0)
    );
  }
  private jobOptions(p: Player, recommendation?: PrivateCard) {
    const eligible = (
      this.starter && !recommendation ? JOURNEY_TEST_JOBS : JOURNEY_JOBS
    ).filter((job) => this.eligibleJob(p, job) && job.id !== p.work?.data.id);
    // Reopening a stored recommendation retains the old private order. The
    // pending offer itself stays in memory as immutable job closures, not as
    // public card IDs. Each stage of this shuffle draws uniformly without
    // replacement via the production crypto RNG (injectable in fixtures).
    const stored = recommendation?.recommendedJobs ?? [];
    const jobs = stored.flatMap(
      (id) => eligible.find((job) => job.id === id) ?? [],
    );
    const known = new Set(stored);
    const unseen = eligible.filter((job) => !known.has(job.id));
    while (unseen.length > 1)
      jobs.push(unseen.splice(this.rand(0, unseen.length), 1)[0]);
    jobs.push(...unseen);
    if (recommendation)
      recommendation.recommendedJobs = jobs.map((job) => job.id);

    // A position identifies an immutable offer, not a job. Disclosing the
    // authoritative salary/name only after consuming it keeps the draw blind.
    const offer = this.id("career");
    const options = jobs.map((job, index) =>
      this.pick(
        "career-" + offer + "-" + (index + 1),
        `직업 카드 ${index + 1}번 뽑기`,
        () => {
          if (p.work)
            Object.assign(p.work.card, {
              zone: "album",
              status: "closed",
              choice: "이전 직장",
            });
          p.salary = job.salary + p.raise;
          p.job = { id: job.id, title: job.title };
          p.work = {
            data: job,
            card: this.record(p, job.title, job.description, "job", {
              definitionId: job.id,
              zone: "table",
              status: "active",
              amount: p.salary,
            }),
          };
          if (recommendation)
            Object.assign(recommendation, {
              zone: "album",
              status: "used",
              choice: job.title,
            });
          this.note = `${this.names[p.seat]} · ${job.title} · 급여 ${n(p.salary)}만 원`;
          this.choice(p, "job-reveal", "새 직업", [
            this.pick("career-confirm-" + offer, "확인하고 계속", () => {
              if (recommendation) this.pending = undefined;
              else this.showFork(p, 2);
            }),
          ]);
        },
      ),
    );
    if (recommendation)
      options.push(
        this.pick("later", "추천서 보관", () => {
          this.pending = undefined;
        }),
      );
    this.choice(
      p,
      "job",
      recommendation ? "이직 추천서" : "직업 카드 뽑기",
      options,
      "선택한 진로의 섞인 직업 카드에서 한 장을 뒤집으면 새 직업과 급여가 확정돼요.",
    );
  }
  private housing(p: Player) {
    // Homes are catalogue choices, not unique inventory. Another player
    // owning the same type never removes it. Cash-only validation stays in
    // the authoritative legal-move list, including for unaffordable listings.
    const deck = [...(this.starter ? JOURNEY_TEST_HOMES : JOURNEY_HOMES)].sort(
      (a, b) => Number(a.price > p.cash) - Number(b.price > p.cash),
    );
    const offer = this.id("housing");
    const buy = (home: JourneyHome) =>
      this.pick(
        home.id,
        home.title,
        () => {
          p.cash -= home.price;
          p.home = { id: home.id, title: home.title, sale: home.sale };
          p.place = {
            data: home,
            card: this.record(
              p,
              home.title,
              `은퇴 매각가 ${n(home.sale[0])} / ${n(home.sale[1])}만 원`,
              "home",
              {
                definitionId: home.id,
                zone: "table",
                status: "active",
                amount: -home.price,
              },
            ),
          };
          this.showFork(p, 4);
        },
        {
          cash: -home.price,
          detail: `은퇴 매각가 ${n(home.sale[0])} 또는 ${n(home.sale[1])}만 원 (각 50%)`,
          homeSale: home.sale,
          blocked: home.price > p.cash,
        },
      );
    const choices = deck.map(buy).map((option) => ({
      ...option,
      key: "journeyPick:" + offer + "-" + option.id,
    }));
    this.choice(p, "home", "주택 박람회", [
      ...choices,
      this.pick("skip", "집을 사지 않기", () => this.showFork(p, 4)),
    ]);
  }
  private closeInvestment(p: Player) {
    if (!p.investment) return;
    const { type, card } = p.investment;
    const amount =
      type === "business"
        ? this.rand(0, 10) < (p.skill >= 2 ? 6 : 5)
          ? cost.businessReturn
          : 0
        : type === "deposit"
          ? cost.depositReturn
          : this.rand(0, 2)
            ? cost.fundHigh
            : cost.fundLow;
    this.money(p, amount);
    Object.assign(card, {
      amount,
      choice: "이미 현금 반영",
      status: "closed",
      zone: "album",
    });
    this.note = `${this.names[p.seat]} · ${card.title} 회수 ${n(amount)}만 원`;
    delete p.investment;
  }
  private addCue(
    cell: string,
    kind: JourneyMovement["cues"][number]["kind"],
    data: { amount?: number; passenger?: JourneyPassenger } = {},
  ) {
    this.movement?.cues.push({
      id: this.id("FX"),
      cell,
      step: this.movement.path.length,
      kind,
      ...data,
    });
  }
  private board(p: Player, role: "spouse" | "child", eventId: string) {
    const rider: JourneyPassenger = {
      id: this.id("P"),
      role,
      eventId,
      seat:
        role === "spouse"
          ? 1
          : 2 + p.passengers.filter((r) => r.role === "child").length,
    };
    p.passengers.push(rider);
    p.carSeats = rider.seat >= 4 ? 6 : p.carSeats;
    this.addCue(p.position, "board", { passenger: rider });
  }
  private pass(p: Player, cell: JourneyCell) {
    if (p.lived.has(cell.id)) return;
    p.lived.add(cell.id);
    if (cell.effects.includes("salary") && p.salary) {
      this.money(p, p.salary);
      this.addCue(cell.id, "salary", { amount: p.salary });
      this.note = `${this.names[p.seat]} · 급여 ${n(p.salary)}만 원`;
      if (p.maidenSalary) {
        p.maidenSalary = false;
        this.record(p, "첫 월급", "처음으로 급여를 받았어요.", "keepsake", {
          amount: p.salary,
        });
      }
    }
    if (cell.effects.includes("spouse")) {
      const card = this.record(
        p,
        "결혼",
        "예식장부터 두 사람이 함께 달려요.",
        "keepsake",
      );
      this.board(p, "spouse", card.id);
    }
    if (cell.effects.includes("baby")) {
      p.memory += 2;
      const card = this.record(
        p,
        "아기가 태어났어요",
        "빈 뒷좌석에 아이가 탔어요. 추억 +2.",
        "keepsake",
      );
      this.board(p, "child", card.id);
    }
  }
  private roll(p: Player) {
    const roll = this.rand(1, 11);
    this.journey = { remaining: roll, roll, id: ++this.serial, offset: 0 };
    this.advanceJourney(p, false);
  }
  private advanceJourney(p: Player, continuation: boolean) {
    const travel = this.journey;
    if (!travel) return;
    if (continuation && !travel.remaining) {
      this.arrive(p, JOURNEY_CELLS[p.position]);
      return;
    }
    this.movement = {
      id: ++this.serial,
      actor: p.seat,
      roll: travel.roll,
      rollId: travel.id,
      offset: travel.offset,
      continuation,
      from: p.position,
      path: [],
      cues: [],
    };
    this.note = `${this.names[p.seat]} · ${travel.remaining}칸 남음`;
    while (travel.remaining > 0) {
      const current = JOURNEY_CELLS[p.position];
      const selected = p.branchHistory.at(-1)?.lane;
      const next =
        current.next.length === 2
          ? current.next[selected === "B" ? 1 : 0]
          : current.next[0];
      if (!next) throw new Error("Missing Journey road from " + current.id);
      const cell = JOURNEY_CELLS[next];
      p.position = next;
      this.movement!.path.push(next);
      const cuesBefore = this.movement!.cues.length;
      travel.remaining--;
      travel.offset++;
      this.pass(p, cell);
      if (this.checkpoints && this.movement!.cues.length > cuesBefore) {
        this.interrupted = true;
        return;
      }
      if (cell.effects.includes("retire")) {
        this.addCue(cell.id, "retire");
        this.retire(p);
        return;
      }
      if (cell.effects.includes("stop")) {
        this.addCue(cell.id, "stop");
        if (p.nextRaise) {
          p.raise += p.nextRaise;
          p.salary += p.nextRaise;
          p.nextRaise = 0;
          if (p.work) p.work.card.amount = p.salary;
        }
        if (cell.segment === 1) {
          if (p.track === "college") {
            p.salary = cost.collegeSalary;
            this.record(
              p,
              "졸업",
              "첫 출근 광장에서 전문직을 골라요.",
              "keepsake",
            );
          }
          this.jobOptions(p);
        } else if (cell.segment === 3) this.housing(p);
        else {
          if (cell.segment === 5 || cell.segment === 6) this.closeInvestment(p);
          this.showFork(p, cell.segment + 1);
        }
        return;
      }
    }
    this.arrive(p, JOURNEY_CELLS[p.position]);
  }
  private arrive(p: Player, cell: JourneyCell) {
    if (cell.effects.includes("twins")) {
      this.choice(p, "twins", "쌍둥이 소식", [
        this.pick(
          "welcome",
          "두 아이 맞이하기",
          () => {
            this.money(p, -cost.twins);
            const card = this.record(
              p,
              "쌍둥이",
              "두 아이가 차례로 뒷좌석에 탔어요.",
              "keepsake",
              { amount: -cost.twins },
            );
            this.board(p, "child", card.id);
            this.board(p, "child", card.id);
            this.endTurn();
          },
          { detail: "200만 원", ...this.loan(p, cost.twins) },
        ),
        this.pick("stay", "지금 그대로", () => this.endTurn()),
      ]);
      return;
    }
    const shop = this.shop;
    if (cell.effects.includes("shop") && shop && shop.owner !== p.seat) {
      const owner = this.players[shop.owner],
        free = owner.retired;
      this.choice(p, "shop", `${this.names[shop.owner]} 님의 사진관`, [
        this.pick(
          "photo",
          free
            ? "무료 기념 촬영 · 추억 1"
            : "단체 사진 찍기 · 100만 원 · 추억 2",
          () => {
            if (!free) {
              this.money(p, -cost.visit);
              this.money(owner, cost.visit);
            }
            p.memory += free ? 1 : 2;
            this.record(
              p,
              "동네 사진관",
              "친구의 사진관에서 기념사진을 남겼어요.",
              "keepsake",
              { amount: free ? 0 : -cost.visit },
            );
            this.endTurn();
          },
          free ? {} : this.loan(p, cost.visit),
        ),
        this.pick("pass", "그냥 지나가기", () => this.endTurn()),
      ]);
      return;
    }
    if (cell.effects.includes("event") && this.events.length) {
      const event =
        cell.id === "J7-B09"
          ? this.events.find((item) => item.id === "repair-bill")
          : this.drawEvent(p);
      if (event) {
        if (this.checkpoints) {
          // The selected definition exists only in this server closure until the draw.
          const draw = this.id("draw");
          this.drawDeadline = this.now() + 90000;
          this.choice(
            p,
            "event-draw",
            "사건 카드 한 장",
            [
              this.pick(draw, "카드 뽑기", () => {
                this.pending = undefined;
                this.drawDeadline = undefined;
                this.applyEvent(p, event);
              }),
            ],
            "이 칸에 도착했어요. 덱에서 한 장을 뽑아 이번 사건을 확인하세요.",
          );
        } else this.applyEvent(p, event);
        return;
      }
    }
    this.endTurn();
  }
  private drawEvent(p: Player) {
    const eligible = (event: JourneyEvent) =>
      event.id !== p.lastEvent && this.allowed(p, event.condition);
    // This playthrough's eligible cards circulate; cards already earned by
    // players remain separate owned instances even if a definition is redrawn.
    if (!this.deck.some(eligible)) {
      this.deck = [...this.events];
    }
    const choices = this.deck.filter(eligible);
    if (!choices.length) return;
    const event = choices[this.rand(0, choices.length)];
    this.deck.splice(this.deck.indexOf(event), 1);
    return event;
  }
  private effects(p: Player, effect: JourneyEffect) {
    this.money(p, effect.cash ?? 0);
    p.skill += effect.skill ?? 0;
    p.memory += effect.memory ?? 0;
  }
  private applyEvent(p: Player, event: JourneyEvent) {
    p.lastEvent = event.id;
    if (event.mode === "held") {
      this.record(p, event.title, event.description, "event", {
        zone: "hand",
        status: "stored",
        ability: event.ability,
        definitionId: event.id,
      });
      this.endTurn();
      return;
    }
    const card = this.record(p, event.title, event.description, "event", {
      definitionId: event.id,
      zone: "album",
      status: "active",
    });
    const finish = (effect: JourneyEffect, choice?: string) => {
      this.effects(p, effect);
      Object.assign(card, {
        status: "applied",
        amount: effect.cash ?? 0,
        retirementValue: cost.eventRetirement,
        choice,
      });
      this.endTurn();
    };
    if (event.mode === "immediate" && event.effect.repair) {
      const repair = p.cards.find(
        (c) => c.zone === "hand" && c.ability === "repair",
      );
      if (repair) {
        this.choice(
          p,
          "repair",
          event.title,
          [
            this.pick("use", "보장권 사용 · 지출 0", () => {
              Object.assign(repair, {
                zone: "album",
                status: "used",
                choice: event.title,
              });
              finish({}, "보장권 사용");
            }),
            this.pick(
              "pay",
              "300 내고 카드 보관",
              () => finish({ cash: -cost.repair }, "보장권 보관"),
              this.loan(p, cost.repair),
            ),
          ],
          event.description,
        );
        return;
      }
      finish({ cash: -cost.repair });
      return;
    }
    if (event.mode === "immediate") {
      finish(event.effect);
      return;
    }
    const options = event.options.map((opt) =>
      this.pick(opt.id, opt.label, () => finish(opt.effect, opt.label), {
        blocked: !this.allowed(p, opt.require),
        cash: opt.effect.cash,
        skill: opt.effect.skill,
        memory: opt.effect.memory,
        ...this.loan(p, -(opt.effect.cash ?? 0)),
      }),
    );
    if (!options.some((opt) => !opt.blocked)) {
      finish({}, "가능한 선택 없음");
      return;
    }
    this.choice(p, "event", event.title, options, event.description);
  }
  private retire(p: Player) {
    if (p.retired) return;
    const cash = p.cash,
      homeSale = p.place ? p.place.data.sale[this.rand(0, 2)] : 0;
    const debt = (p.debt / cost.loanUnit) * cost.loanRepay;
    const bonus = p.bonus;
    const childCount = p.passengers.filter(
      (rider) => rider.role === "child",
    ).length;
    const childBonus = childCount * cost.childRetirement;
    const memories = p.cards.filter(
      (card) =>
        card.kind === "event" &&
        card.zone === "album" &&
        card.status === "applied",
    );
    const eventCount = memories.length;
    const eventBonus = eventCount * cost.eventRetirement;
    const arrivalOrder =
      this.players.filter((player) => player.retired).length + 1;
    const arrivalBonus = Math.max(
      0,
      cost.firstArrival - (arrivalOrder - 1) * cost.arrivalStep,
    );
    p.retired = true;
    p.settlement = {
      cash,
      homeSale,
      bonus,
      childCount,
      childBonus,
      eventCount,
      eventBonus,
      arrivalOrder,
      arrivalBonus,
      debt,
      net:
        cash + homeSale + bonus + childBonus + eventBonus + arrivalBonus - debt,
    };
    if (p.place)
      Object.assign(p.place.card, {
        status: "closed",
        zone: "album",
        choice: "은퇴 매각",
        amount: homeSale,
      });
    if (bonus)
      this.record(p, "은퇴 산책", "산책로 완주 보상", "keepsake", {
        amount: bonus,
      });
    p.representative = p.cards
      .filter(
        (c) =>
          c.kind === "keepsake" || (c.kind === "event" && c.zone === "album"),
      )
      .slice(-3)
      .map(({ title, cell }) => ({ title, cell }));
    if (childBonus)
      this.record(
        p,
        "자녀와 함께한 여정",
        `자녀 ${childCount}명 × ${cost.childRetirement}만 원. 배우자와 운전자는 제외해요.`,
        "keepsake",
        { amount: childBonus, choice: "은퇴 정산에만 반영" },
      );
    if (eventBonus)
      this.record(
        p,
        "인생 기록 정산",
        `완료 사건 ${eventCount}장 × ${cost.eventRetirement}만 원. 카드의 즉시 보상과 별개인 은퇴 보상이에요.`,
        "keepsake",
        { amount: eventBonus, choice: "은퇴 정산에만 반영" },
      );
    this.record(
      p,
      "등대 마을 도착",
      `${arrivalOrder}번째 은퇴. 먼저 도착한 1·2·3번째에게 300·200·100만 원을 더해요.`,
      "keepsake",
      { amount: arrivalBonus, choice: "은퇴 정산에만 반영" },
    );
    this.endTurn();
  }
  override act(me: number, key: string) {
    const p = this.players[me];
    if (!p) return false;
    const before = {
      cash: p.cash,
      debt: p.debt,
      skill: p.skill,
      memory: p.memory,
      balances: this.players.map((p) => p.cash),
      cards: new Map(p.cards.map((c) => [c.id, c.status])),
      cues: new Set(this.movement?.cues.map((c) => c.id)),
      salary: p.salary,
    };
    const decision = this.pending;
    const option = decision?.options.find((o) => o.key === key);
    this.interrupted = false;
    this.ending = false;
    if (!super.act(me, key)) return false;
    const lines: string[] = [];
    const newCues =
      this.movement?.actor === me
        ? this.movement.cues.filter((c) => !before.cues.has(c.id))
        : [];
    const pay = newCues
      .filter((c) => c.kind === "salary")
      .reduce((sum, c) => sum + (c.amount ?? 0), 0);
    if (pay) lines.push(`급여 입금 +${n(pay)}만 원`);
    for (const cue of newCues.filter((c) => c.kind === "board"))
      lines.push(
        cue.passenger?.role === "spouse"
          ? "결혼 · 배우자가 함께 탔어요"
          : "새 가족 · 아이가 함께 탔어요",
      );
    const changed = p.cards.filter(
      (c) =>
        c.zone !== "hand" &&
        c.status !== "active" &&
        before.cards.get(c.id) !== c.status,
    );
    for (const c of changed) {
      if (["첫 월급", "결혼", "아기가 태어났어요", "쌍둥이"].includes(c.title))
        continue;
      lines.push(
        (c.kind === "event"
          ? c.description
          : c.kind === "investment" && c.status === "closed"
            ? `${c.title} 회수 ${n(c.amount ?? 0)}만 원`
            : c.title) + (c.choice ? " · " + c.choice : ""),
      );
    }
    const held = p.cards.some(
      (c) => c.zone === "hand" && !before.cards.has(c.id),
    );
    if (held) lines.push("새 손패 1장 · 내용은 본인의 카드에서 확인");
    for (const other of this.players) {
      const amount = other.cash - before.balances[other.seat];
      if (other.seat !== me && amount)
        lines.push(
          `${this.names[other.seat]} 님 현금 ${amount > 0 ? "+" : ""}${n(amount)}만 원`,
        );
    }
    if (p.salary !== before.salary) lines.push(`다음 급여 ${n(p.salary)}만 원`);
    // Report the applied income/expense, not borrowed cash as a windfall.
    // Only the public transaction amount is emitted; debt remains private.
    const cash = p.cash - before.cash - (p.debt - before.debt),
      skill = p.skill - before.skill,
      memory = p.memory - before.memory;
    if (cash || skill || memory || lines.length) {
      if (!lines.length && option) lines.push(option.label);
      this.receipts.push({
        id: this.cue.index,
        actor: me,
        movementId: key === "journeyRoll" ? this.movement?.id : undefined,
        title: newCues.some((c) => c.passenger?.role === "spouse")
          ? "결혼 · 함께 달리는 여정"
          : newCues.some((c) => c.kind === "board")
            ? "가족이 늘었어요"
            : pay
              ? "급여가 도착했어요"
              : (changed.at(-1)?.title ??
                (held ? "새로운 기회" : (decision?.title ?? "이번 여정"))),
        lines: [...new Set(lines)],
        cash,
        retirementValue:
          changed.reduce((sum, c) => sum + (c.retirementValue ?? 0), 0) ||
          undefined,
        skill,
        memory,
        cell: p.position,
      });
      this.receipts = this.receipts.slice(-24);
    }
    if (this.checkpoints) {
      const receipt = this.receipts.at(-1);
      const fresh = receipt?.id === this.cue.index ? receipt : undefined;
      // Picking an explicit event option already confirms that result; do not
      // demand a second, identical acknowledgement for a mandatory choice.
      const needsResult =
        this.ending &&
        fresh &&
        !p.retired &&
        (!decision || decision.kind === "event-draw");
      const beforeChoice =
        !!this.pending &&
        changed.some((c) => c.kind === "investment" && c.status === "closed") &&
        (key === "journeyRoll" || key.startsWith("journeyContinue:"));
      if (fresh && (this.interrupted || needsResult || beforeChoice)) {
        this.checkpointKeepsChoice = beforeChoice;
        if (!this.interrupted) this.journey = undefined;
        const id = this.id("checkpoint");
        this.checkpoint = {
          id,
          actor: me,
          key: "journeyContinue:" + id,
          remaining: this.interrupted ? (this.journey?.remaining ?? 0) : 0,
          deadline: this.now() + 90000,
          receipt: fresh,
        };
      } else if (this.ending) this.finishTurn();
    }
    return true;
  }
  timeoutAt() {
    return this.checkpoint?.deadline ?? this.drawDeadline;
  }
  expire(now: number) {
    const checkpoint = this.checkpoint;
    if (checkpoint && now >= checkpoint.deadline)
      return this.act(checkpoint.actor, checkpoint.key);
    if (
      this.drawDeadline &&
      now >= this.drawDeadline &&
      this.pending?.kind === "event-draw"
    )
      return this.act(this.turn, this.pending.options[0].key);
    return false;
  }
  private continueJourney() {
    const checkpoint = this.checkpoint;
    if (!checkpoint) return;
    this.checkpoint = undefined;
    if (this.checkpointKeepsChoice) {
      this.checkpointKeepsChoice = false;
      return;
    }
    // Presence of a journey means a path checkpoint, including an event on
    // the last rolled tile. Effects already applied are never repeated.
    if (this.journey) this.advanceJourney(this.players[checkpoint.actor], true);
    else this.endTurn();
  }
  private optionBlocked(p: Player, pending: Pending, option: Option) {
    return pending.kind === "home" && option.cash !== undefined
      ? -option.cash > p.cash
      : option.blocked;
  }
  legal() {
    if (this.result) return [];
    const p = this.active();
    const checkpoint = this.checkpoint;
    if (checkpoint)
      return [
        action(
          checkpoint.key,
          checkpoint.remaining ? "확인하고 계속 이동" : "확인하고 진행",
          () => this.continueJourney(),
        ),
      ];
    const pending = this.pending;
    if (pending)
      return pending.options
        .filter((opt) => !this.optionBlocked(p, pending, opt))
        .map((opt) => action(opt.key, opt.label, opt.run));
    return [
      action("journeyRoll", "회전판 돌리기", () => this.roll(p)),
      ...p.cards
        .filter((c) => c.zone === "hand" && c.ability === "career" && p.work)
        .map((c) =>
          action("journeyUse:" + c.id, c.title + " 사용", () =>
            this.jobOptions(p, c),
          ),
        ),
    ];
  }
  display(me: number): Omit<Table, "moves" | "turn" | "cue"> {
    const own = this.players[me],
      pending = this.pending;
    const acting = this.turn === me && !this.result;
    const view: JourneyCityView = {
      version: 2,
      checkpoint: this.checkpoint
        ? structuredClone(this.checkpoint)
        : undefined,
      receipts: structuredClone(this.receipts),
      shop: this.shop ? { ...this.shop } : undefined,
      debt: own?.debt,
      players: this.players.map((p) => {
        const {
          seat,
          position,
          cash,
          salary,
          skill,
          memory,
          job,
          home,
          passengers,
          carSeats,
          retired,
          branchHistory,
        } = p;
        return {
          seat,
          position,
          cash,
          salary,
          skill,
          memory,
          job,
          home,
          passengers: passengers.map((r) => ({ ...r })),
          carSeats,
          retired,
          branchHistory: branchHistory.map((b) => ({ ...b })),
          handCount: p.cards.filter((c) => c.zone === "hand").length,
          settlement:
            p.settlement && (this.result || seat === me)
              ? { ...p.settlement }
              : undefined,
          representative: this.result ? p.representative : undefined,
        };
      }),
      cards:
        own?.cards.map(
          ({ ability, recommendedJobs: _recommendedJobs, ...c }) => ({
            ...c,
            useKey:
              acting &&
              !pending &&
              c.zone === "hand" &&
              ability === "career" &&
              own.work
                ? "journeyUse:" + c.id
                : undefined,
          }),
        ) ?? [],
      movement: this.movement ? structuredClone(this.movement) : undefined,
      pending: pending
        ? {
            kind: pending.kind,
            actor: pending.actor,
            cell: pending.cell,
            title:
              pending.actor === me ||
              ["path", "event", "repair", "twins", "shop"].includes(
                pending.kind,
              )
                ? pending.title
                : "선택 중",
            detail:
              pending.actor === me ||
              ["event", "repair", "twins", "shop"].includes(pending.kind)
                ? pending.detail
                : undefined,
            options:
              pending.actor === me
                ? pending.options.map((option) => {
                    const { run, ...opt } = option;
                    return pending.kind === "home"
                      ? {
                          ...opt,
                          blocked: this.optionBlocked(
                            this.players[me],
                            pending,
                            option,
                          ),
                        }
                      : opt;
                  })
                : [],
          }
        : undefined,
    };
    return {
      journeyCity: view,
      headline: this.result
        ? "등대 마을 정산"
        : this.pending?.kind === "path"
          ? JOURNEY_CELLS[this.active().position].label
          : "인생 여정",
      stats: this.stats((i) => ({
        value: `${n((this.result || i === me ? this.players[i].settlement?.net : undefined) ?? this.players[i].cash)}만 원`,
      })),
    };
  }
}
