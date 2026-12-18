import type { Id } from "./games.ts";
export type AchievementDefinition = {
  id: string;
  title: string;
  description: string;
  game?: Id;
  goal?: number;
};
/** Labels are shared; only the authenticated server can award or count progress. */
export const achievementCatalog: readonly AchievementDefinition[] = [
  {
    id: "table-first",
    title: "첫 자리",
    description: "일반전 또는 랭크전 한 판을 기권 없이 마치기",
    goal: 1,
  },
  {
    id: "table-regular",
    title: "테이블 단골",
    description: "일반전·랭크전 누적 25판을 기권 없이 마치기",
    goal: 25,
  },
  {
    id: "table-explorer",
    title: "컬렉션 탐험가",
    description: "서로 다른 게임 5종을 기권 없이 마치기",
    goal: 5,
  },
  {
    id: "table-partner",
    title: "믿음직한 짝꿍",
    description: "팀 윷놀이 10판을 기권 없이 마치기",
    goal: 10,
  },
  {
    id: "table-placed",
    title: "나의 첫 엠블럼",
    description: "한 종목의 랭크 배치를 마치고, 기권 없이 경기 완료",
    goal: 1,
  },
  {
    id: "one-last-card",
    title: "마지막 한 장",
    game: "one",
    description:
      "직전 내 차례에 한 장을 남긴 뒤, 뽑기·패스 없이 다음 내 차례에 우승",
  },
  {
    id: "yacht-yacht",
    title: "주사위의 신",
    game: "yacht",
    description: "요트에 실제 요트 점수를 기록하고 경기 완료",
  },
  {
    id: "stud-showdown",
    title: "쇼다운의 주인",
    game: "stud",
    description: "공개 승부로 단독 우승 3회",
  },
  {
    id: "blackjack-21",
    title: "정확히 스물하나",
    game: "blackjack",
    description: "정확히 21점으로 단독 우승",
  },
  {
    id: "liar-call",
    title: "간파",
    game: "liar",
    description: "한 경기에서 도전 성공 2회 후 경기 완료",
  },
  {
    id: "gomoku-streak",
    title: "다섯 수의 달인",
    game: "gomoku",
    description: "같은 시즌 랭크전 3연승",
  },
  {
    id: "hearts-clean",
    title: "무결점",
    game: "hearts",
    description: "한 경기를 벌점 0으로 완료",
  },
  {
    id: "sevens-seven",
    title: "일곱 개의 문",
    game: "sevens",
    description: "누적 단독 우승 7회",
  },
  {
    id: "eights-eight",
    title: "여덟 번째 행운",
    game: "eights",
    description: "8을 내고 그 경기에서 단독 우승",
  },
  {
    id: "domino-empty",
    title: "빈손의 미학",
    game: "domino",
    description: "손을 모두 비워 단독 우승",
  },
  {
    id: "yut-stack",
    title: "같이 가자",
    game: "yut",
    description: "업은 말을 직접 완주시켜 팀 또는 개인 우승을 확정",
  },
  {
    id: "world-landmark",
    title: "야경 설계자",
    game: "world-trip",
    description: "한 판에서 서로 다른 도시의 랜드마크 3개 건설 후 경기 완료",
  },
  {
    id: "oldmaid-survive",
    title: "가벼운 발걸음",
    game: "oldmaid",
    description: "같은 시즌 일반전·랭크전 합산 5연속 생존",
  },
  {
    id: "chess-mate",
    title: "체크메이트",
    game: "chess",
    description: "체크메이트로 누적 3승",
  },
  {
    id: "janggi-upset",
    title: "한 수 위",
    game: "janggi",
    description: "랭크전에서 경기 시작 RP가 나보다 100 이상 높은 상대에게 승리",
  },
  {
    id: "journey-family",
    title: "한 차 가득",
    game: "journey",
    description: "차에 가족 5명이 탄 상태로 경기 완료",
  },
];
export const achievementNames = Object.fromEntries(
  achievementCatalog.map((a) => [a.id, a.title]),
);
