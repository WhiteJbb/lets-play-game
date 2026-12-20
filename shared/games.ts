import type { RenjuFoul } from "./renju.ts";
import type { FriendCommand, FriendList } from "./friends.ts";
import type { Outcome } from "./account.ts";

export const YACHT_UPPER_TARGET = 63;
export const YACHT_UPPER_AWARD = 35;

export const catalog = {
  yacht: {
    name: "요트 다이스",
    kind: "주사위",
    min: 2,
    max: 6,
    tag: "주사위 5개로 만드는 최고의 조합",
    rules: [
      "한 차례에 최대 3번까지 굴려요. 원하는 주사위를 눌러 킵하고 나머지만 다시 굴릴 수 있어요.",
      "빈 칸 하나를 선택하면 바로 점수가 확정돼요. 조합이 안 맞으면 0점으로도 채울 수 있어요.",
      "숫자 1~6의 소계가 63점 이상이면 보너스 35점. 자유 선택, 포카드(같은 눈 4개 이상), 풀하우스(3+2)는 조건에 맞으면 다섯 눈의 합이에요.",
      "네 눈이 연속이면 15점, 다섯 눈이 연속이면 30점, 다섯 눈이 같으면 50점. 12칸에 보너스를 더해 승부해요.",
    ],
  },
  one: {
    name: "원카드",
    kind: "카드",
    min: 2,
    max: 6,
    tag: "공격을 넘기고 손패를 털어내요",
    rules: [
      "7장씩 받고 같은 무늬나 숫자를 내요. 없거나 내지 않으려면 한 장 받고 넘겨요. 마지막 한 장은 자동으로 알려줘요.",
      "2는 +2, 일반 A는 +3, ♠A는 +5, 흑백 조커는 +7, 컬러 조커는 +12예요. 맨 위 카드에 따라 이어 낼 수 있는 패가 달라요.",
      "7은 무늬 변경, J는 다음 사람 건너뛰기, Q는 방향 변경, K는 한 번 더. 먼저 다 내거나 마지막까지 남으면 승리! 20장부터 탈락해요.",
    ],
  },
  stud: {
    name: "세븐 카드 스터드",
    kind: "카드",
    min: 2,
    max: 6,
    tag: "공개 패와 숨은 패의 심리전",
    rules: [
      "칩 40개로 시작해 칩을 이어 쓰며 마지막 한 명까지 계속해요. 첫 앤티는 1칩이고 5핸드마다 두 배(최대 40칩)예요. 각자 비공개 2장과 공개 1장으로 시작해요. 첫 공개 카드가 가장 낮은 사람이 앤티만큼 추가로 내요.",
      "4~6번째 카드는 공개, 마지막은 비공개. 이후에는 공개 조합이 가장 높은 사람이 먼저 행동해요. 동률은 자리순. 상대가 올리면 콜하거나 폴드할 수 있어요.",
      "한 거리에서 베팅·레이즈는 합쳐 최대 2회, 증액은 3~4번째에 앤티만큼, 이후 두 배. 7장 중 최강 5장으로 승부해요. 올인은 낸 금액까지만 각 팟에 참여하고, 동점의 나머지 칩은 자리순으로 나눠요. 핸드마다 정산 후 다음 핸드를 시작해요. 전적은 최종 우승 때 한 번만 기록해요.",
    ],
  },
  blackjack: {
    name: "블랙잭",
    kind: "카드",
    min: 2,
    max: 6,
    tag: "21점을 넘기지 않고 친구보다 높게",
    rules: [
      "각자 두 장으로 시작해 한 장 더 받거나 그만 받아요. A는 1 또는 11, J·Q·K는 10점이에요.",
      "21점이면 자동으로 멈춰요. 21점을 넘으면 바로 버스트가 되어 그 차례를 마쳐요.",
      "모두 멈추면 패를 공개해 21 이하에서 가장 높은 사람이 이겨요. 공동 1위와 전원 버스트는 무승부예요.",
    ],
  },
  liar: {
    name: "라이어스 다이스",
    kind: "주사위",
    min: 2,
    max: 6,
    tag: "내 주사위만 보고 상대의 허세 잡기",
    rules: [
      "각자 주사위 5개로 시작해요. 내 눈만 보고 테이블 전체에 같은 눈이 최소 몇 개 있는지 선언해요.",
      "개수를 늘리거나, 같은 개수에 더 높은 눈을 불러요. 1은 와일드가 아니에요. 의심되면 직전 선언에 도전!",
      "맞는 선언이면 도전한 사람, 아니면 선언한 사람이 주사위 하나를 잃어요. 주사위를 잃은 사람부터 새 라운드를 시작해요. 그 사람이 탈락했다면 다음 생존자부터예요.",
    ],
  },
  gomoku: {
    name: "오목",
    kind: "보드",
    min: 2,
    max: 2,
    tag: "가로, 세로, 대각선으로 다섯 돌",
    rules: [
      "검은 돌부터 15×15 교차점에 번갈아 놓아요.",
      "렌주 금수를 적용해요. 흑돌은 삼삼·사사·장목이 금지되고 정확히 5개를 이어야 이겨요. 백돌은 금수 없이 5개 이상이면 이겨요.",
      "정확한 5목을 동시에 만들면 흑돌도 승리해요. 금수 자리는 ×로 표시하며 둘 수 없어요. 대회식 오프닝·흑백 교환은 없이 번갈아 시작해요.",
    ],
  },
  hearts: {
    name: "하트",
    kind: "카드",
    min: 4,
    max: 4,
    tag: "벌점 카드를 옆 사람에게",
    rules: [
      "패 교환 없이 13번 진행해요. ♣2부터 시작하고, 먼저 낸 무늬가 있다면 따라 내요. 그 무늬 중 가장 높은 카드를 낸 사람이 모두 가져가고 다음 선이 돼요.",
      "첫 트릭에는 가급적 벌점 카드를 못 내요. 하트가 한 번 나오기 전에는 다른 무늬가 있다면 하트로 시작할 수 없어요.",
      "하트는 장당 1점, ♠Q는 13점. 26점을 독점하면 나만 0점, 나머지는 26점! 벌점이 가장 적으면 승리.",
    ],
  },
  sevens: {
    name: "세븐스",
    kind: "카드",
    min: 2,
    max: 6,
    tag: "7을 중심으로 이어가는 숫자 줄",
    rules: [
      "카드를 모두 나눠 받고 ♦7부터 시작해요. 무늬마다 7로 줄을 열 수 있어요.",
      "같은 무늬에 숫자가 이어지도록 A부터 K까지 붙여요. 못 내면 패스, 먼저 손을 비우면 승리!",
    ],
  },
  eights: {
    name: "크레이지 에이트",
    kind: "카드",
    min: 2,
    max: 6,
    tag: "8 한 장으로 뒤집는 무늬",
    rules: [
      "5장씩 받고 같은 숫자나 무늬를 내요. 8은 아무 때나 내고 무늬를 골라요.",
      "한 장을 뽑으면 차례가 넘어가요. 먼저 다 내면 승리! 뽑을 카드 없이 모두가 연속으로 패스하면 손패가 가장 적은 사람이 이겨요.",
    ],
  },
  domino: {
    name: "도미노",
    kind: "보드",
    min: 2,
    max: 4,
    tag: "양 끝에 같은 숫자의 패를 연결",
    rules: [
      "0부터 6까지 조합된 패 28개를 써요. 2명은 7개씩, 3~4명은 5개씩 받아요. 첫 사람은 아무 패나 놓아요.",
      "왼쪽이나 오른쪽 끝에 숫자가 같게 이어 놓아요. 놓을 수 있는 패가 나올 때까지 하나씩 뽑고, 더미가 비었으면 차례를 넘겨요.",
      "먼저 다 놓으면 승리. 전부 막히면 남은 눈 합이 가장 적은 사람이 이겨요.",
    ],
  },
  yut: {
    name: "윷놀이",
    kind: "보드",
    min: 2,
    max: 4,
    tag: "업고 잡고, 네 말을 먼저 집으로",
    rules: [
      "2인전 또는 4인 팀전. 홀수 자리는 청팀, 짝수 자리는 홍팀이에요. 팀마다 말 4개를 함께 움직여요.",
      "도·개·걸·윷·모는 1~5칸. 윷·모엔 다시 던진 뒤 원하는 순서로 써요. 점 있는 윷가락만 평평하면 빽도(뒤로 1칸)예요. 잡으면 윷·모와 별개로 한 번 더 던져요. 위쪽 모서리에 정확히 멈추면 다음 이동에 지름길을 고를 수 있어요.",
      "같은 편은 업고 상대는 잡아요. 도·개·걸로 잡으면 다시 던져요. 오른쪽 아래 출구를 지나간 말 4개면 승리!",
    ],
  },
  "world-trip": {
    name: "세계일주",
    kind: "보드",
    min: 2,
    max: 5,
    tag: "세계 도시를 사고, 돌아와서 야경을 지어요",
    rules: [
      "6,000,000원으로 출발해 주사위 두 개로 이동해요. 빈 도시는 토지만 사고, 내 도시에 정확히 돌아왔을 때 한 단계씩 지어요.",
      "남의 도시에 닿으면 통행료를 낸 뒤 현금으로 도시를 인수할 수 있어요. 두 도시의 노선을 완성하면 양쪽 통행료가 올라요. 마지막엔 현금과 도시 평가액을 합산해요.",
    ],
  },
  oldmaid: {
    name: "도둑잡기",
    kind: "카드",
    min: 3,
    max: 6,
    tag: "마지막 조커를 피하고 짝을 맞춰요",
    rules: [
      "총 53장을 한 장 이내 차이로 나눠 갖고, 처음에는 같은 숫자나 글자 두 장씩 직접 끌어 버려요. 모두 짝을 정리하면 뽑기가 시작돼요.",
      "내 다음 사람의 뒷면 중 한 장을 골라요. 뽑아 짝이 생기면 직접 두 장을 버린 뒤 차례를 넘겨요. 손을 비우면 차례에서 빠져요.",
      "내 패를 직접 정리하거나 버튼으로 섞으면 상대는 같은 순서의 뒷면을 봐요. 내 패에서 뽑는 중에는 순서를 바꿀 수 없어요.",
      "조커 한 장이 남은 사람만 패배, 나머지는 모두 승리예요.",
    ],
  },
  chess: {
    name: "체스",
    kind: "보드",
    min: 2,
    max: 2,
    tag: "킹을 몰아넣는 결정적인 한 수",
    rules: [
      "백부터 내 기물을 누르고 표시된 칸을 골라요. 내 킹을 위험에 두는 수는 불가능해요.",
      "킹을 룩 쪽으로 두 칸 옮기면 캐슬링. 앙파상은 바로 다음 수만, 끝 줄에 닿은 폰은 퀸·룩·비숍·나이트 중 하나로 승격해요.",
      "체크를 피할 수 없으면 패배. 스테일메이트, 기물 부족, 같은 배치 3회, 50수 규칙에 해당하면 자동으로 비겨요.",
    ],
  },
  janggi: {
    name: "장기",
    kind: "보드",
    min: 2,
    max: 2,
    tag: "포다리를 놓고 궁성을 지켜요",
    rules: [
      "초부터 내 기물을 선택해 표시된 교차점으로 옮겨요. 궁과 사는 자기 궁성 안에서 선을 따라 한 칸씩 움직여요.",
      "마와 상은 중간 길이 막히면 못 움직여요. 포는 다른 기물 하나를 넘어야 하며 포를 넘거나 잡지 못해요.",
      "외통장군이면 승리. 두 궁이 마주 보고 다음 응수 뒤에도 그대로면 빅장. 빅장·연속 두 번 쉼·같은 위치 3회는 무승부예요.",
    ],
  },
  journey: {
    name: "인생 여정",
    kind: "보드",
    min: 2,
    max: 6,
    tag: "도시의 일곱 갈림길을 지나 등대까지",
    rules: [
      "회전판으로 1~10칸 이동해요. 급여는 지나거나 멈춰도 받고, 사건 카드는 정확히 멈춰야 뽑아요.",
      "의무 정차에서는 남은 이동을 버리고 다음 길을 골라요. 친구가 도착할 때까지 기다리지 않아요.",
      "모두 은퇴하면 현금과 주택 매각금, 은퇴 보너스에서 대출을 갚고 남은 순자산을 비교해요.",
    ],
  },
} as const;
export type Id = keyof typeof catalog;
export const ids = Object.keys(catalog) as Id[];
// Keep the previous game ID as an input/read alias only, never a second tile.
export const gameId = (value: unknown): Id | undefined =>
  value === "market"
    ? "world-trip"
    : typeof value === "string" && Object.hasOwn(catalog, value)
      ? (value as Id)
      : undefined;
export const playerCounts = (game: Id) =>
  game === "yut"
    ? [2, 4]
    : Array.from(
        { length: catalog[game].max - catalog[game].min + 1 },
        (_, i) => catalog[game].min + i,
      );
export const suits = ["♣", "♦", "♥", "♠"];
export const ranks = [
  "A",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "J",
  "Q",
  "K",
];
export const MONO_JOKER = 52;
export const COLOR_JOKER = 53;
export const SPADE_ACE = 39;
export const isJoker = (c: number) => c === MONO_JOKER || c === COLOR_JOKER;
export const cardName = (c: number) =>
  c === MONO_JOKER
    ? "흑백 조커"
    : c === COLOR_JOKER
      ? "컬러 조커"
      : suits[Math.floor(c / 13)] + ranks[c % 13];
export type Tile = [number, number];
export type Move = { key: string; label: string };
export type Stat = {
  name: string;
  value: string;
  cards?: number[];
  hidden?: number;
  dice?: number[];
};
export type CueKind =
  | "deal"
  | "play"
  | "draw"
  | "roll"
  | "keep"
  | "score"
  | "place"
  | "reveal"
  | "chip"
  | "turn";
export type TableCue = {
  index: number;
  kind: CueKind;
  actor?: number;
  side?: "left" | "right";
};
// Only a completed Stud showdown has public best-five evidence. An uncontested
// pot never carries cards here (not even the surviving player's).
export type StudVerdict =
  | { kind: "uncontested" }
  | {
      kind: "showdown";
      hands: { seat: number; cards: number[] }[];
      decision:
        | { kind: "tie" }
        | {
            kind: "comparison";
            title: string;
            shared?: string;
            first: { seat: number; value: string };
            second: { seat: number; value: string };
          };
    };
export type BlackjackState = "playing" | "held" | "bust";
export type Table = {
  market?: import("./market.ts").MarketView;
  nightMarket?: import("./night-market.ts").NightMarketView;
  receipt?: string;
  maid?: {
    phase: "prepare" | "draw" | "discard";
    pairKey?: string;
    ready: boolean[];
    // Only completed discards are public. Pair capabilities/slots are private.
    discards: { seq: number; actor: number; cards: [number, number] }[];
    pairs: { slots: [number, number]; key: string }[];
    shuffleKey?: string;
    target: number;
    count: number;
    // Private capability for rearranging this viewer's own current slots.
    // Target cards always travel only as a numeric count.
    arrangeKey?: string;
  };
  duel?: import("./classics.ts").Duel;
  yut?: import("./classics.ts").YutView;
  journeyCity?: import("./journey-city.ts").JourneyCityView;
  journey?: import("./journey.ts").JourneyView;
  cue: TableCue;
  turn: number;
  result?: string;
  outcome?: Outcome;
  // Public only after the hand is settled, in original seat order.
  finalOutcomes?: readonly Outcome[];
  headline: string;
  note?: string;
  stats: Stat[];
  moves: Move[];
  hand?: number[];
  center?: number[];
  dice?: number[];
  kept?: number[];
  sheet?: {
    labels: string[];
    rows: (number | null)[][];
    upper: { subtotal: number; bonus: number }[];
  };
  gomokuControl?: import("./chess-control.ts").ChessControl;
  chessControl?: import("./chess-control.ts").ChessControl;
  grid?: number[];
  winningLine?: number[];
  forbidden?: Record<number, RenjuFoul>;
  last?: number;
  chain?: Tile[];
  tiles?: Tile[];
  stud?: {
    street: number;
    pot: number;
    verdict?: StudVerdict;
    handNumber?: number;
    between?: boolean;
    ante?: number;
    lastPot?: number;
    payouts?: number[];
  };
  lanes?: number[][];
  count?: number;
  // Staging metadata is derived only from visible cards and public actions.
  yacht?: { round: number; rolls: number };
  shedding?: {
    suit: number;
    choosing: boolean;
    attack: number;
    reversed: boolean;
    handLimit?: number;
    eliminated?: number[];
    calls?: { target: number; key: string }[];
    declared?: number[];
    callResult?: {
      target: number;
      actor: number;
      drawn: number;
      index: number;
    };
  };
  blackjack?: { score: number; states: BlackjackState[]; revealed: boolean };
  heartTrick?: {
    round: number;
    open: boolean;
    seats: number[];
    collector?: number;
  };
  liarReveal?: { qty: number; face: number; actual: number; loser: number };
  liarBid?: { qty: number; face: number; by: number };
};
export type Snapshot = {
  code: string;
  game: Id;
  rev: number;
  me: number;
  host: number;
  players: { name: string; online: boolean; avatar?: string; departed?: boolean; finished?: boolean }[];
  // Private to this viewer: mutual friend accounts already in this waiting room.
  seatedFriends?: string[];
  // Viewer-only relationship states; no account ids or seat credentials.
  seatContacts?: import("./friends.ts").SeatContact[];
  table?: Table;
  boardVersion?: number;
  gomokuClock?: import("./chess-control.ts").ChessClock;
  chessClock?: import("./chess-control.ts").ChessClock;
  cardHints?: boolean;
  notice?: string;
  confirmingResult?: true;
  record?: { outcome: Outcome; saved: boolean };
  rank?: import("./rank.ts").RankRoom;
  rankResult?: import("./rank.ts").RankPersonalResult;
};
export type Request = {
  kind:
    | "create"
    | "join"
    | "resume"
    | "leave"
    | "start"
    | "cancel"
    | "choose"
    | "chessClock"
    | "gomokuClock"
    | "cardHints"
    | "rankMode"
    | "rankReady"
    | "move"
    | "remove"
    | "sync"
    | "friends"
    | "acceptInvite";
  friend?: FriendCommand;
  invitation?: string;
  code?: string;
  name?: string;
  token?: string;
  game?: Id | "market";
  key?: string;
  rev?: number;
  seat?: number;
  gomokuClock?: import("./chess-control.ts").ChessClock;
  chessClock?: import("./chess-control.ts").ChessClock;
  cardHints?: boolean;
  mode?: import("./rank.ts").RankMode;
  ready?: boolean;
};
export type EntryIssue = "roomCode" | "nickname";
export type Reply = {
  error?: string;
  entryIssue?: EntryIssue;
  reauth?: boolean;
  recoveredName?: string;
  token?: string;
  code?: string;
};
export interface Up {
  request: (req: Request, ack: (reply: Reply) => void) => void;
}
export interface Down {
  friends: (list: FriendList | null) => void;
  state: (snapshot: Snapshot) => void;
  seatAvatars: (update: {
    code: string;
    rev: number;
    avatars: (string | null)[];
  }) => void;
  gone: (reason: string) => void;
  reauth: (reason: string) => void;
}
