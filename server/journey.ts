import { Game, action, die } from "./core.ts";
import {
  JOURNEY_LAST,
  JOURNEY_TUITION,
  JOURNEY_YEARS,
  journeyBadgeCount,
  journeyChapter,
  journeyStops,
  journeyTotal,
} from "../shared/journey.ts";
import type {
  JourneyAct,
  JourneyKind,
  JourneyOption,
  JourneyPath,
  JourneyStory,
  JourneyView,
} from "../shared/journey.ts";

type Player = {
  position: number;
  path?: JourneyPath;
  funds: number;
  skill: number;
  memory: number;
  promotions: number;
};
const make = (
  text: string,
  effect: JourneyOption["effect"],
  extra: Pick<JourneyOption, "needsSkill" | "info"> = {},
): JourneyOption => ({ text, effect, ...extra });
const stories: Record<
  JourneyKind,
  readonly [JourneyStory, JourneyStory, JourneyStory]
> = {
  work: [
    {
      title: "첫 일감",
      text: "공방에서 밀린 주문을 도와달라는 연락이 왔어요.",
      options: [
        make("이번 주 수입 챙기기", { funds: 4 }),
        make("기술을 배우며 돕기", { funds: 1, skill: 2 }),
      ],
    },
    {
      title: "맡아 보는 프로젝트",
      text: "작은 팀을 맡거나 기획을 도울 수 있어요.",
      options: [
        make(
          "책임 맡고 급여 올리기",
          { funds: -3, promotion: 1 },
          { needsSkill: 3 },
        ),
        make("이번 작업에 집중하기", { funds: 3 }),
        make("역량 쌓기", { skill: 2 }),
      ],
    },
    {
      title: "경험을 넘기는 일",
      text: "쌓아 온 일을 다음 팀에 건넬 기회가 생겼어요.",
      options: [
        make("경험을 글로 묶기", { funds: 4, skill: 1 }),
        make("신입의 첫 프로젝트 돕기", { skill: 1, memory: 3 }),
        make(
          "책임 맡고 급여 올리기",
          { funds: -3, promotion: 1 },
          { needsSkill: 3 },
        ),
      ],
    },
  ],
  learn: [
    {
      title: "밤 수업",
      text: "퇴근 후 동네에 작은 수업이 열렸어요.",
      options: [
        make("저녁 수업 등록", { funds: -2, skill: 3 }),
        make("도서관에서 독학", { skill: 1, memory: 1 }),
      ],
    },
    {
      title: "비어 있는 작업실",
      text: "공유 작업실을 하루 빌릴 수 있어요.",
      options: [
        make("새 장비로 실험하기", { funds: -3, skill: 4 }),
        make("제작 모임과 같이 쓰기", { skill: 2, memory: 1 }),
      ],
    },
    {
      title: "배움의 다음 장",
      text: "오래 해온 일에서 벗어나 새 분야를 둘러봐요.",
      options: [
        make("집중 연수 떠나기", { funds: -4, skill: 4, memory: 1 }),
        make("하루 수업 들어 보기", { skill: 2, memory: 1 }),
      ],
    },
  ],
  memory: [
    {
      title: "마지막 버스",
      text: "정류장에 바닷가로 가는 저녁 버스가 들어왔어요.",
      options: [
        make("바닷가에서 하루 보내기", { funds: -2, memory: 3 }),
        make("친구와 동네 한 바퀴", { memory: 1, funds: 1 }),
      ],
    },
    {
      title: "폐역 전시회",
      text: "오랫동안 닫혀 있던 역이 전시장으로 문을 열었어요.",
      options: [
        make("멀리 있는 친구 부르기", { funds: -3, memory: 4 }),
        make("혼자 걸으며 그림 남기기", { memory: 2, skill: 1 }),
      ],
    },
    {
      title: "짐 없이 떠나는 날",
      text: "오래 미뤄 온 여행에 가기 좋은 때예요.",
      options: [
        make("여행 기록 한 권 만들기", { funds: -3, memory: 4, skill: 1 }),
        make("오래된 친구와 장터 가기", { memory: 3 }),
      ],
    },
  ],
  town: [
    {
      title: "골목의 벼룩시장",
      text: "쓰지 않는 물건을 내려놓고 이웃을 만나요.",
      options: [
        make("정리하고 자금 만들기", { funds: 3 }),
        make("수리 코너에 합류하기", { skill: 1, memory: 2 }),
      ],
    },
    {
      title: "빈 점포의 주말",
      text: "주말만 빌릴 수 있는 빈 점포가 생겼어요.",
      options: [
        make("이웃과 작은 가게 열기", { funds: -2, skill: 2, memory: 3 }),
        make("장터 일손 보태기", { funds: 2, memory: 1 }),
      ],
    },
    {
      title: "동네에 남길 것",
      text: "사라질 뻔한 작업실을 주민들과 함께 정리해요.",
      options: [
        make("자료집을 함께 만들기", { funds: -2, skill: 2, memory: 3 }),
        make("장비 정리하고 기부하기", { funds: 2, memory: 2 }),
      ],
    },
  ],
  rest: [
    {
      title: "아무 약속 없는 날",
      text: "일정에 빈칸이 생겼어요. 오늘은 어떻게 보낼까요?",
      options: [
        make("생활비 아끼기", { funds: 2 }),
        make("집에서 사진 정리하기", { memory: 2 }),
      ],
    },
    {
      title: "한 박자 쉬어요",
      text: "바빴던 한 해를 돌아볼 시간이 생겼어요.",
      options: [
        make("다음 해를 위해 저축하기", { funds: 3 }),
        make("내 작업을 돌아보기", { skill: 1, memory: 2 }),
      ],
    },
    {
      title: "마지막 페이지",
      text: "여행의 끝에서 일과 기억을 차분히 정리해요.",
      options: [
        make("남은 일을 잘 마무리하기", { funds: 3, skill: 1 }),
        make("함께한 사람들에게 편지 보내기", { memory: 3 }),
      ],
    },
  ],
};

function spinFour() {
  // Use the same CSPRNG adapter as every other live or isolated-preview game.
  // Rejection, not modulo: each of the four steps remains equally likely.
  let step = die();
  while (step > 4) step = die();
  return step;
}

export class Journey extends Game {
  people: Player[] = this.names.map(() => ({
    position: 0,
    funds: 7,
    skill: 0,
    memory: 0,
    promotions: 0,
  }));
  year = 1;
  phase: JourneyAct = "origin";
  stop?: JourneyKind;
  last?: JourneyView["last"];
  constructor(names: string[], privateStep = spinFour) {
    super(names);
    if (names.length < 2 || names.length > 5)
      throw Error("인생 여정은 2~5명이 필요해요.");
    this.step = privateStep;
  }
  private step: () => number;
  private wage(p: Player) {
    return p.path === "field"
      ? 4 + p.promotions
      : p.path === "study" && this.year >= 3
        ? 5 + p.promotions
        : 0;
  }
  private begin(path: JourneyPath) {
    const p = this.people[this.turn];
    p.path = path;
    if (path === "study") {
      p.funds -= JOURNEY_TUITION;
      p.skill += 2;
    }
    this.phase = "travel";
    this.note = `${this.names[this.turn]} 님은 ${path === "study" ? "공부부터 시작해요" : "바로 일을 시작해요"}.`;
  }
  private advance() {
    const p = this.people[this.turn],
      wage = this.wage(p),
      amount = this.step();
    const from = p.position;
    const to = Math.min(JOURNEY_LAST, from + amount);
    p.funds += wage;
    p.position = to;
    this.stop = journeyStops[to];
    this.last = { actor: this.turn, from, to, roll: amount, pay: wage };
    this.phase = "choice";
    const role =
      p.path === "study" && this.year < 3 ? "배우는 해" : `급여 ${wage}`;
    this.note = `${this.names[this.turn]} 님 · ${amount}칸 이동 · ${role}`;
  }
  private story() {
    return (
      this.stop &&
      stories[this.stop][journeyChapter(this.people[this.turn].position)]
    );
  }
  private blocked(p: Player, option: JourneyOption) {
    if (option.needsSkill && p.skill < option.needsSkill)
      return `역량 ${option.needsSkill} 필요`;
    if (option.effect.promotion && p.promotions >= 2)
      return "급여는 두 번까지 올릴 수 있어요";
    if (option.effect.promotion && this.year >= JOURNEY_YEARS)
      return "다음 해가 없어요";
    if ((option.effect.funds ?? 0) + p.funds < 0)
      return `자금 ${-(option.effect.funds ?? 0)} 필요`;
    return undefined;
  }
  private resolve(option: JourneyOption) {
    const p = this.people[this.turn],
      d = option.effect;
    p.funds += d.funds ?? 0;
    p.skill += d.skill ?? 0;
    p.memory += d.memory ?? 0;
    p.promotions += d.promotion ?? 0;
    this.note = `${this.names[this.turn]} 님 · ${option.text}`;
    this.stop = undefined;
    this.turn = (this.turn + 1) % this.n;
    if (this.turn === 0 && this.year === JOURNEY_YEARS) {
      this.phase = "finish";
      this.best(this.people.map(journeyTotal));
      return;
    }
    if (this.turn === 0) this.year++;
    this.phase = this.people[this.turn].path ? "travel" : "origin";
  }
  legal() {
    if (this.phase === "origin")
      return [
        action("origin:field", "바로 일 시작", () => this.begin("field")),
        action("origin:study", "공부하고 일 시작", () => this.begin("study")),
      ];
    if (this.phase === "travel")
      return [action("roll", "길 룰렛 돌리기", () => this.advance())];
    if (this.phase === "choice")
      return (this.story()?.options ?? []).flatMap((opt, i) =>
        this.blocked(this.people[this.turn], opt)
          ? []
          : [action("journey:" + i, opt.text, () => this.resolve(opt))],
      );
    return [];
  }
  display() {
    const story = this.story(),
      p = this.people[this.turn],
      kind = this.stop;
    const journey: JourneyView = {
      year: this.year,
      phase: this.phase,
      last: this.last && { ...this.last },
      people: this.people.map((p) => ({
        ...p,
        badges: journeyBadgeCount(p),
        score: journeyTotal(p),
        pay: this.wage(p),
      })),
      event:
        story && kind
          ? {
              title: story.title,
              text: story.text,
              kind,
              choices: story.options.map((opt, i) => ({
                ...opt,
                effect: { ...opt.effect },
                key: "journey:" + i,
                blocked: this.blocked(p, opt),
              })),
            }
          : undefined,
    };
    return {
      journey,
      headline: this.result
        ? "열 해의 기록"
        : `${this.year}년차 · ${this.phase === "origin" ? "첫 길을 고르세요" : this.phase === "travel" ? "다음 정류장으로" : (story?.title ?? "이번 해 선택")}`,
      stats: this.stats((i) => ({
        value: this.result
          ? `${journey.people[i].score}점`
          : `자금 ${journey.people[i].funds} · 역량 ${journey.people[i].skill} · 추억 ${journey.people[i].memory}`,
      })),
    };
  }
}
