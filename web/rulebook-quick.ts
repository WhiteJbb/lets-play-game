import type { Id } from "../shared/games.ts";

export type RuleMemo = {
  goal: string;
  steps: readonly [string, string, string];
  exception: string;
  emphasis?: readonly string[];
};

type CoreId = Exclude<Id, "market" | "world-trip" | "journey">;
type RuleId = Id | "market" | "world-trip";

// A quick memo is additive. The full rulebook and its worked example stay intact.
const coreMemos = {
  yacht: {
    goal: "점수판 12칸을 채워 가장 높은 총점을 만들어요.",
    steps: [
      "주사위 5개 굴리기",
      "남길 눈은 킵하고 최대 두 번 더 굴리기",
      "빈 점수 칸 하나 확정",
    ],
    exception: "한 칸은 한 번만 써요. 상단 소계 63점 이상이면 +35점.",
    emphasis: [
      "첫 굴림을 포함해 세 번",
      "비어 있는 칸 하나",
      "상단 여섯 칸의 소계가 63점 이상",
    ],
  },
  one: {
    goal: "손패를 먼저 비우거나 마지막 한 명으로 남으면 이겨요.",
    steps: [
      "같은 무늬나 숫자로 내기",
      "안 내면 한 장 뽑기",
      "한 장 남으면 원카드 먼저! 20장이면 탈락",
    ],
    exception:
      "7은 무늬 변경. 공격 중에는 방어 규칙이 먼저고, 컬러 조커는 막을 수 없어요.",
    emphasis: [
      "같은 무늬의 3",
      "컬러 조커 위에는 어떤 카드도 낼 수 없어서",
      "7은 아무 무늬 위에도",
    ],
  },
  stud: {
    goal: "핸드를 반복해 칩이 남은 마지막 한 사람이 이겨요.",
    steps: [
      "공개 패와 낼 칩 확인",
      "체크·콜·증액·폴드 중 선택",
      "남은 사람에게 다음 패",
    ],
    exception: "한 단계에서 베팅과 레이즈는 합쳐 두 번까지예요.",
    emphasis: ["브링인", "합쳐 최대 2번", "가장 강한 5장", "완전히 동률"],
  },
  blackjack: {
    goal: "21점 이하에서 친구들보다 높으면 이겨요.",
    steps: [
      "내 두 장의 합 확인",
      "한 장 더 또는 그만 받기",
      "모두 끝나면 점수 비교",
    ],
    exception: "21점은 자동으로 멈춰요. 21점을 넘으면 바로 탈락해요.",
    emphasis: [
      "합계가 21이면 자동 확정",
      "21을 넘으면 버스트",
      "A 한 장을 11점",
      "모두 버스트",
    ],
  },
  liar: {
    goal: "내 주사위를 마지막까지 남겨요.",
    steps: [
      "내 눈만 보고 개수와 눈 선언",
      "다음 차례엔 더 높여 부르거나 도전",
      "도전하면 틀린 쪽이 주사위 한 개 잃기",
    ],
    exception: "1은 와일드가 아니에요. 같은 개수로 올릴 땐 눈을 높여야 해요.",
    emphasis: [
      "개수를 늘리거나",
      "실제 개수가 선언 이상이면",
      "1도 다른 눈과 똑같이",
    ],
  },
  gomoku: {
    goal: "흑은 정확히 5개, 백은 5개 이상을 한 줄로 이어요.",
    steps: [
      "흑돌부터 시작",
      "금수 ×를 피해 빈 교차점 선택",
      "백과 흑이 번갈아 두기",
    ],
    exception:
      "흑만 삼삼·사사·장목 금지. 정확한 5목을 동시에 만들면 승리가 우선해요.",
    emphasis: ["삼삼·사사·장목", "정확한 5목", "가짜 3", "두 번 눌러 두기"],
  },
  hearts: {
    goal: "13트릭을 마치고 벌점이 가장 적으면 이겨요.",
    steps: [
      "♣2부터 시작",
      "먼저 나온 무늬가 있으면 따라 내기",
      "그 무늬 최고 카드가 트릭 가져가기",
    ],
    exception: "하트 1점, ♠Q 13점. 혼자 26점을 모두 가져가면 내가 0점이 돼요.",
    emphasis: [
      "반드시 따라 내요",
      "첫 트릭",
      "다른 무늬가 손에 있을 때",
      "총 26점을 모두",
    ],
  },
  sevens: {
    goal: "가장 먼저 손패를 모두 내요.",
    steps: [
      "♦7로 첫 줄 열기",
      "다른 무늬도 7로 열거나 줄 끝에 숫자 잇기",
      "낼 수 없으면 패스",
    ],
    exception:
      "이미 열린 줄은 같은 무늬의 바로 다음 숫자만 붙여요. 뽑는 더미는 없어요.",
    emphasis: ["♦7부터", "왼쪽·오른쪽 끝의 바로 다음 숫자", "뽑는 더미는 없고"],
  },
  eights: {
    goal: "무늬를 바꿔 가며 손패를 먼저 비워요.",
    steps: [
      "무늬나 숫자가 같은 카드 찾기",
      "한 장 내거나 한 장 뽑기",
      "8을 냈다면 다음 무늬 고르기",
    ],
    exception:
      "8은 아무 무늬에도 낼 수 있어요. 뽑은 카드는 같은 차례에 못 내요.",
    emphasis: [
      "같은 차례에 바로 낼 수는 없어요",
      "8은 무늬·숫자가 맞지 않아도",
      "가장 적은 사람",
    ],
  },
  domino: {
    goal: "내 도미노를 가장 먼저 다 놓아요.",
    steps: [
      "줄의 양끝 숫자 확인",
      "같은 눈을 맞춰 한쪽 끝에 붙이기",
      "못 붙이면 한 개씩 뽑고, 더미가 비면 넘기기",
    ],
    exception:
      "0도 맞춰야 할 숫자예요. 모두 막히면 남은 패의 눈 합이 낮을수록 좋아요.",
    emphasis: ["왼쪽 또는 오른쪽 끝", "0(빈 면)도 하나의 눈", "연속으로 패스"],
  },
  yut: {
    goal: "우리 팀 말 네 개를 먼저 출구 밖으로 보내요.",
    steps: [
      "윷 던지기",
      "쓸 결과와 움직일 말 고르기",
      "도착점 선택해 모아 둔 결과 쓰기",
    ],
    exception:
      "윷·모나 상대 말을 잡으면 한 번 더. 같은 이동의 추가 던지기는 겹치지 않아요.",
    emphasis: [
      "평평한 면",
      "한 결과를 여러 말에 나눠",
      "정확히 멈추면",
      "출구에 정확히 멈춘 말",
    ],
  },
  oldmaid: {
    goal: "손패를 비우고, 마지막 조커의 주인이 되지 않아요.",
    steps: [
      "처음에는 같은 두 장을 직접 끌어 버리기",
      "모두 준비되면 다음 사람에게서 한 장 뽑기",
      "뽑은 카드의 짝도 직접 골라 버리기",
    ],
    exception:
      "조커는 짝이 없어요. 내 패는 상대가 뽑고 있지 않을 때만 정리할 수 있어요.",
    emphasis: [
      "조커는 어떤 카드와도 짝이 되지",
      "내가 정리한 순서",
      "조커가 남은 사람은 패배",
    ],
  },
  chess: {
    goal: "상대 킹이 빠져나갈 수 없는 체크메이트를 만들어요.",
    steps: [
      "내 기물 한 개 고르기",
      "표시된 목적지로 이동하거나 잡기",
      "내 킹이 체크라면 먼저 위협 없애기",
    ],
    exception: "체크가 아닌데 둘 수가 없으면 패배가 아니라 무승부예요.",
    emphasis: [
      "내 킹이 공격받게 되는 수",
      "캐슬링:",
      "앙파상:",
      "스테일메이트",
      "양쪽이 각각 50수",
    ],
  },
  janggi: {
    goal: "상대 궁이 장군을 피할 수 없는 외통장군을 만들어요.",
    steps: [
      "초부터 내 기물 고르기",
      "표시된 교차점에 놓거나 잡기",
      "장군을 받았다면 먼저 막기",
    ],
    exception: "포는 기물 하나를 넘어야 해요. 포를 넘거나 잡을 수는 없어요.",
    emphasis: [
      "반드시 기물 하나를 뛰어넘어요",
      "포를 뛰어넘거나 포를 잡을 수는 없어요",
      "장군이 아닐 때만",
      "빅장",
    ],
  },
} satisfies Record<CoreId, RuleMemo>;

const oldMarket: RuleMemo = {
  goal: "8라운드 뒤 내 칩과 점포·개발비의 합이 가장 크면 이겨요.",
  steps: [
    "주사위 한 개 굴리기",
    "빈 점포 매입 또는 내 점포 개발",
    "남의 점포는 임대료 자동 정산",
  ],
  exception:
    "개발은 내 점포에 도착할 때만 한 단계씩 해요. 이 판은 기존 칩 규칙이에요.",
  emphasis: ["8라운드", "60칩", "24·38·54칩", "임대료는 기본의 2·3·5배"],
};
const worldTrip: RuleMemo = {
  goal: "현금과 도시 평가액을 합친 최종 순자산이 가장 높으면 이겨요.",
  steps: [
    "주사위 두 개로 도시 이동",
    "빈 도시는 토지만 매입",
    "내 도시에 다시 도착하면 한 단계 건설",
  ],
  exception:
    "지나가거나 도시 정보를 열면 건설할 수 없어요. 이 판의 원화는 게임용이에요.",
  emphasis: ["주사위 두 개", "토지만 매입", "정확히 도착", "12초", "공동 우승"],
};
const oldJourney: RuleMemo = {
  goal: "10년 뒤 자금·역량·추억·배지를 합쳐 가장 높은 기록을 만들어요.",
  steps: [
    "첫 차례에 취업 또는 공부 선택",
    "급여를 받고 룰렛으로 1~4칸 이동",
    "도착한 곳의 선택 하나 고르기",
  ],
  exception: "지도 끝에 먼저 닿아도 모두 10년을 채워요.",
  emphasis: ["교육비 3", "1~4칸", "10년차", "역량의 2배와 추억의 2배"],
};
const cityJourney: RuleMemo = {
  goal: "일곱 갈림길 뒤 모두 은퇴하면 최종 순자산이 가장 높은 사람이 이겨요.",
  steps: [
    "첫 갈림길에서 취업 또는 대학 선택",
    "회전판을 돌려 1~10칸 이동",
    "정차 카드 확인·사건 덱 뽑기 후 진행",
  ],
  exception:
    "사건은 도착할 때만 뽑아요. 은퇴 때 자녀 1명당400만 원·완료사건 1장당50만 원·도착순서 보너스를 더해요.",
  emphasis: [
    "의무 정차",
    "통과해도 적용",
    "정확히 도착",
    "은퇴 정산",
    "순자산에 따로 합산하지 않아요",
  ],
};

export function quickRulebook(
  game: RuleId,
  version: { legacyJourney?: boolean; legacyMarket?: boolean } = {},
): RuleMemo {
  if (game === "journey")
    return version.legacyJourney ? oldJourney : cityJourney;
  // The old id still exists on the compatibility baseline and old payloads.
  if (game === "market" || game === "world-trip")
    return game === "market" || version.legacyMarket ? oldMarket : worldTrip;
  return coreMemos[game as CoreId];
}
