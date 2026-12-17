import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  ChevronUp,
  Dices,
  Landmark,
  MapPin,
  Plane,
  Ticket,
  Wallet,
  X,
} from "lucide-react";
import type { Move, Snapshot, Table } from "../shared/games.ts";
import type { LiveSnapshot } from "./session.ts";
import {
  nightSpaces,
  nightRoutes,
  type NightMarketView,
} from "../shared/night-market.ts";
import NightMarketScene from "./night-market-scene.tsx";
import { marketSeatColors } from "./night-market-colors.ts";
import {
  NightNote,
  NightNoteStacks,
  walletOrder,
  won,
} from "./night-wallet-art.tsx";
import "./night-market-ui.css";

type Transfer = {
  id: string;
  from?: number;
  to?: number;
  amount: number;
  notes: number[];
  text: string;
};
export type NightMarketFinish = {
  host: boolean;
  solo: boolean;
  ready: boolean;
  locked: boolean;
  start: () => void;
  cancel: () => void;
  focus: Ref<HTMLElement>;
};
const keyOf = (move: Move) => move.key.split("@", 1)[0];
const unit = (n: number) => String(n + 1).padStart(2, "0");
const slotColor = (i: number) => marketSeatColors[i % marketSeatColors.length];
const isRealSeat = (seat: unknown): seat is number =>
  typeof seat === "number" && Number.isInteger(seat) && seat >= 0 && seat <= 4;
const party = (s: Snapshot, seat: unknown) =>
  isRealSeat(seat) ? (s.players[seat]?.name ?? "좌석 " + (seat + 1)) : "은행";

function DetailSheet({
  title,
  children,
  close,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    id = useId();
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    node
      .querySelector<HTMLElement>("[data-night-autofocus]")
      ?.focus({ preventScroll: true });
    return () => {
      if (node.open) node.close();
    };
  }, []);
  return (
    <dialog
      className="nightSheet shellSheet"
      aria-labelledby={id}
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="nightSheetCard">
        <header>
          <h2 id={id}>{title}</h2>
          <button
            type="button"
            className="nightClose"
            onClick={close}
            aria-label="닫기"
            data-night-autofocus
          >
            <X size={21} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

function CashLog({ view, s }: { view: NightMarketView; s: Snapshot }) {
  const transfers = view.history.filter(
    (e) => typeof e.amount === "number" && e.amount > 0,
  );
  return (
    <section className="nightLog" aria-label="최근 입출금">
      <h3>최근 입출금</h3>
      {!transfers.length ? (
        <p>아직 입출금 기록이 없어요.</p>
      ) : (
        <ol>
          {[...transfers]
            .slice(-12)
            .reverse()
            .map((e) => (
              <li key={e.id}>
                <span>
                  {e.to === s.me ? (
                    <ArrowDownLeft size={14} aria-hidden color="#aee1cc" />
                  ) : (
                    <ArrowUpRight size={14} aria-hidden color="#e5ab91" />
                  )}
                  <span>
                    <strong>{e.text}</strong>
                    <small>
                      {party(s, e.from)} → {party(s, e.to)}
                    </small>
                  </span>
                </span>
                <b>
                  {e.to === s.me ? "+" : e.from === s.me ? "−" : ""}
                  {won(e.amount ?? 0)}
                </b>
              </li>
            ))}
        </ol>
      )}
    </section>
  );
}
function WalletSheet({
  s,
  view,
  close,
}: {
  s: Snapshot;
  view: NightMarketView;
  close: () => void;
}) {
  const [tab, setTab] = useState<"notes" | "assets">("notes");
  return (
    <DetailSheet title="내 지갑" close={close}>
      <div className="nightWalletHeadline">
        <p>
          보유 현금<strong>{won(view.wallets[s.me])}</strong>
        </p>
        <p>
          지금 매각하면<strong>{won(view.saleValue[s.me])}</strong>
        </p>
      </div>
      <div className="nightTabs" aria-label="지갑 구분">
        <button
          type="button"
          aria-pressed={tab === "notes"}
          onClick={() => setTab("notes")}
        >
          <Wallet size={15} />
          지폐와 입출금
        </button>
        <button
          type="button"
          aria-pressed={tab === "assets"}
          onClick={() => setTab("assets")}
        >
          <Landmark size={15} />
          보유 도시
        </button>
      </div>
      {tab === "notes" ? (
        <>
          <NightNoteStacks counts={view.bills} expanded />
          <p className="nightWalletFine">
            여행 테마 게임 머니 · 실제 화폐나 누적 자산이 아니에요.
          </p>
          <CashLog view={view} s={s} />
        </>
      ) : (
        <TitleList s={s} view={view} />
      )}
    </DetailSheet>
  );
}

function TitleList({ s, view }: { s: Snapshot; view: NightMarketView }) {
  const owned = nightSpaces.filter(
    (tile) => tile.kind === "city" && view.titles[tile.id]?.owner === s.me,
  );
  return (
    <div className="nightOwnedList">
      <div className="nightValueStrip">
        <p>
          보유 도시 <b>{owned.length}곳</b>
        </p>
        <p>
          최종 평가액 <b>{won(view.propertyValue[s.me])}</b>
        </p>
      </div>
      {!owned.length ? (
        <p className="nightQuiet">아직 소유한 도시가 없어요.</p>
      ) : (
        <ol>
          {owned.map((tile) => {
            const title = view.titles[tile.id]!;
            const level = title.level;
            const build =
              tile.kind === "city" ? tile.modelsByLevel[level] : null;
            const route = view.routes.find(
              (r) =>
                r.owner === s.me &&
                tile.kind === "city" &&
                r.id === tile.routeId,
            );
            return (
              <li key={tile.id}>
                <div
                  className="nightDeedStamp"
                  style={{ "--owner-ink": slotColor(s.me) } as CSSProperties}
                >
                  <Landmark size={18} />
                  <small>{unit(s.me)}</small>
                </div>
                <span>
                  <strong>{tile.name}</strong>
                  <small>
                    {build ?? "빈 부지 · 토지만 보유"}
                    {route ? " · 노선 개통" : ""}
                  </small>
                </span>
                <span>
                  현재 통행료 <b>{won(view.rent[tile.id])}</b>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

function Inspection({
  tileId,
  s,
  view,
  close,
}: {
  tileId: number;
  s: Snapshot;
  view: NightMarketView;
  close: () => void;
}) {
  const tile = nightSpaces[tileId];
  if (!tile) return null;
  const title = view.titles[tileId],
    level = title?.level ?? 0;
  const route =
    tile.kind === "city"
      ? nightRoutes.find((r) => r.id === tile.routeId)
      : undefined;
  const routeOwner = route
    ? view.routes.find((r) => r.id === route.id)?.owner
    : undefined;
  return (
    <aside className="nightInspection" aria-label={tile.name + " 증서"}>
      <div className="nightInspectHead">
        <div>
          <small>{tile.kind === "city" ? "도시 증서" : "특별 칸"}</small>
          <strong>{tile.name}</strong>
        </div>
        <button type="button" aria-label="도시 정보 닫기" onClick={close}>
          <X size={15} />
        </button>
      </div>
      {tile.kind === "city" ? (
        <>
          <dl>
            <div>
              <dt>소유</dt>
              <dd>
                {title
                  ? unit(title.owner) + " · " + party(s, title.owner)
                  : "미매입"}
              </dd>
            </div>
            <div>
              <dt>{title ? "현재 통행료" : "토지 가격"}</dt>
              <dd>{won(title ? view.rent[tileId] : tile.price)}</dd>
            </div>
            <div>
              <dt>건물</dt>
              <dd>{tile.modelsByLevel[level] ?? "빈 부지"}</dd>
            </div>
            {route && (
              <div>
                <dt>연결 노선</dt>
                <dd>
                  {route.name}
                  {isRealSeat(routeOwner) ? " · 개통" : ""}
                </dd>
              </div>
            )}
          </dl>
          {title?.owner === s.me && (
            <small>공사는 내 말이 다시 도착했을 때만 할 수 있어요.</small>
          )}
        </>
      ) : (
        <p>
          {tile.kind === "airport"
            ? "일반 이동으로 지나거나 도착하면 출발 수입을 받아요."
            : tile.kind === "transfer"
              ? "다음 일반 턴에 주사위 합계를 한 칸 조정할 수 있어요."
              : tile.kind === "auction"
                ? "도착한 사람이 미매입 도시를 골라 비공개 경매에 올려요."
                : tile.kind === "cruise"
                  ? "3칸 또는 6칸 앞으로 이동해요."
                  : tile.kind === "expo"
                    ? "박람회 지원금을 받아요."
                    : "여행 카드 한 장을 뽑아요."}
        </p>
      )}
    </aside>
  );
}

function MarketChoiceSelect({
  moves,
  action,
  onMove,
  locked,
}: {
  moves: Move[];
  action: string;
  onMove: (key: string) => void;
  locked: boolean;
}) {
  const [pick, setPick] = useState(moves[0]?.key ?? "");
  const chosen = moves.find((m) => m.key === pick) ?? moves[0];
  if (!chosen) return null;
  const auction = action === "marketAuction",
    auctionBid = action === "marketBid";
  const info = auction
    ? "경매에 올릴 도시"
    : auctionBid
      ? "비공개 입찰가"
      : action === "marketFlight"
        ? "도착할 내 도시"
        : "매각할 도시";
  const send = auction
    ? "경매 열기"
    : auctionBid
      ? "입찰 확정"
      : action === "marketFlight"
        ? "전용기 출발"
        : "은행에 매각";
  return (
    <div className="nightChoiceSelect" data-action={action}>
      <label>
        <span>{info}</span>
        <select
          aria-label={info}
          value={chosen.key}
          onChange={(e) => setPick(e.target.value)}
          disabled={locked}
        >
          {moves.map((m) => (
            <option key={m.key} value={m.key}>
              {m.label}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="nightPrimary"
        disabled={locked}
        onClick={() => onMove(chosen.key)}
        data-market-choice={keyOf(chosen)}
      >
        {send}
        <ArrowRight size={15} />
      </button>
    </div>
  );
}
function Countdown({ until }: { until: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 300);
    return () => window.clearInterval(id);
  }, [until]);
  return (
    <span className="nightDeadline" aria-label="입찰 남은 시간">
      {Math.max(0, Math.ceil((until - now) / 1000))}초
    </span>
  );
}

function CommandDock({
  s,
  t,
  view,
  locked,
  onMove,
}: {
  s: Snapshot;
  t: Table;
  view: NightMarketView;
  locked: boolean;
  onMove: (key: string) => void;
}) {
  const mine = t.turn === s.me;
  const actions = t.moves ?? [];
  const selector = [
    "marketAuction",
    "marketBid",
    "marketFlight",
    "marketSell",
  ] as const;
  const command = selector.find((id) =>
    actions.some((m) => keyOf(m).startsWith(id + ":")),
  );
  const extra = actions.filter(
    (m) => !selector.some((prefix) => keyOf(m).startsWith(prefix + ":")),
  );
  const auction = view.auction;
  const building = view.construction;
  const tile = nightSpaces[view.landed ?? view.positions[t.turn]],
    isPurchase = view.phase === "purchase" && tile?.kind === "city";
  const any = !!actions.length,
    next = building ? nightSpaces[building.city] : undefined;
  let heading = t.result
    ? "정산 완료"
    : !any
      ? "다른 플레이어가 선택하고 있어요"
      : view.phase === "purchase"
        ? tile?.name + " 토지 매입"
        : view.phase === "build"
          ? "한 단계 건설"
          : view.phase === "transfer"
            ? "환승권으로 이동 조정"
            : view.phase === "auction-select"
              ? "경매 도시를 골라요"
              : view.phase === "auction"
                ? "나만의 가격으로 입찰"
                : view.phase === "liquidate"
                  ? "팔아서 지출을 정리해요"
                  : view.phase === "cruise"
                    ? "일주선으로 이동"
                    : "어디로 출발할까요?";
  if (view.phase === "auction" && !any && auction)
    heading = "다른 입찰을 기다리고 있어요";
  const models =
    next?.kind === "city" && building
      ? next.modelsByLevel[building.level]
      : null;
  return (
    <section className="nightCommandDock" aria-label="지금 할 행동">
      <div className="nightCommandInfo">
        <div>
          <strong>{heading}</strong>
          {auction && <Countdown until={auction.expiresAt} />}
        </div>
        {auction ? (
          <small>
            {nightSpaces[auction.city]?.name} · 응답{" "}
            {auction.replied.filter((r, i) => r && !view.bankrupt[i]).length} /{" "}
            {view.bankrupt.filter((x) => !x).length}명{" "}
            {auction.ownBid !== undefined
              ? " · 내 입찰 " + won(auction.ownBid)
              : ""}
          </small>
        ) : building ? (
          <small>
            {models ?? "다음 건물"} · 비용 {won(building.cost)} · 통행료{" "}
            {won(view.rent[building.city])} → {won(building.rent)} ·{" "}
            {building.balance >= 0
              ? "결제 뒤 " + won(building.balance)
              : "보유 현금이 부족해요."}
          </small>
        ) : isPurchase ? (
          <small>
            {won(tile.price)} · 현재 기본 통행료 {won(tile.baseRent)} · 이번에는
            건설하지 않아요.
          </small>
        ) : view.debt ? (
          <small>
            {party(s, view.debt.payer)} → {party(s, view.debt.payee)} · 지급액{" "}
            {won(view.debt.amount)}
          </small>
        ) : view.phase === "roll" && view.dice && !mine ? (
          <small>
            {party(s, t.turn)} 님 차례 · 직전 주사위 {view.dice[0]} +{" "}
            {view.dice[1]}
          </small>
        ) : null}
      </div>
      {(command || extra.length > 0) && (
        <div className="nightCommands">
          {command && (
            <MarketChoiceSelect
              moves={actions.filter((m) => keyOf(m).startsWith(command + ":"))}
              action={command}
              locked={locked}
              onMove={onMove}
            />
          )}
          {extra.map((move) => {
            const base = keyOf(move);
            const quiet = /Skip|PassBid|Forfeit/.test(base);
            return (
              <button
                type="button"
                key={move.key}
                data-market-choice={base}
                disabled={locked}
                className={quiet ? "nightSecondary" : "nightPrimary"}
                onClick={() => onMove(move.key)}
              >
                {base === "roll" ? (
                  <Dices size={19} aria-hidden />
                ) : base.startsWith("marketAdjust:") ? (
                  <Ticket size={15} aria-hidden />
                ) : null}
                {move.label}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

function PlayerRail({
  view,
  s,
  t,
  owner,
  setOwner,
}: {
  view: NightMarketView;
  s: Snapshot;
  t: Table;
  owner: number | null;
  setOwner: (seat: number | null) => void;
}) {
  return (
    <aside className="nightPlayerRail" aria-label="참가자와 현금">
      <header>
        <span>
          <Plane size={16} aria-hidden /> <strong>운항 현황</strong>
        </span>
        <small>
          {view.round} / {view.rounds} 라운드
        </small>
      </header>
      <ol>
        {s.players.map((p, i) => {
          const current = !t.result && t.turn === i,
            city = nightSpaces[view.positions[i]];
          return (
            <li
              key={i}
              data-market-seat={i}
              data-is-turn={current}
              data-bankrupt={!!view.bankrupt[i]}
              style={{ "--seat-color": slotColor(i) } as CSSProperties}
            >
              <button
                type="button"
                aria-pressed={owner === i}
                onClick={() => setOwner(owner === i ? null : i)}
                aria-label={p.name + " 노선 보기"}
              >
                <span className="nightSeatId">{unit(i)}</span>
                <span className="nightSeatInfo">
                  <strong>{p.name}</strong>
                  <small>
                    {view.bankrupt[i]
                      ? "파산 · 관전"
                      : !p.online
                        ? "재접속 대기"
                        : current
                          ? "현재 차례"
                          : city?.name}
                  </small>
                </span>
                <b className="nightSeatCash">{won(view.wallets[i])}</b>
              </button>
            </li>
          );
        })}
      </ol>
      <small className="nightRailHint">
        좌석을 누르면 보유 노선을 모아 봐요.
      </small>
    </aside>
  );
}

function Settlement({
  view,
  s,
  t,
  finish,
  accounting,
  showMap,
}: {
  view: NightMarketView;
  s: Snapshot;
  t: Table;
  finish?: NightMarketFinish;
  accounting: () => void;
  showMap: () => void;
}) {
  const rank = s.players
    .map((p, seat) => ({
      p,
      seat,
      score: view.worth[seat],
      out: !!view.bankrupt[seat],
    }))
    .sort(
      (a, b) =>
        Number(a.out) - Number(b.out) || b.score - a.score || a.seat - b.seat,
    );
  return (
    <section
      className="nightSettlement"
      aria-label="세계일주 최종 정산"
      tabIndex={-1}
      ref={finish?.focus}
    >
      <div>
        <p>세계일주 · 최종 정산</p>
        <h2>{t.result?.replace(/!$/, "") ?? "항공편 종료"}</h2>
      </div>
      <ol>
        {rank.map(({ p, seat, score }) => (
          <li
            key={seat}
            data-won={
              !view.bankrupt[seat] &&
              (t.finalOutcomes
                ? t.finalOutcomes[seat] !== "loss"
                : score === rank[0]?.score)
            }
          >
            <span>
              <i style={{ background: slotColor(seat) }} />
              {p.name}
            </span>
            <small>
              현금 {won(view.wallets[seat])} + 도시 평가액{" "}
              {won(view.propertyValue[seat])}
            </small>
            <strong>{won(score)}</strong>
          </li>
        ))}
      </ol>
      <div className="nightResultActions">
        <button className="nightSecondary" onClick={showMap}>
          최종 지도
        </button>
        <button className="nightSecondary" onClick={accounting}>
          내 지갑과 증서
        </button>
        {finish?.host ? (
          <>
            <button
              className="nightPrimary finishPrimary"
              disabled={!finish.ready}
              onClick={finish.start}
            >
              다시 하기
              <ArrowRight size={15} />
            </button>
            {!finish.solo && (
              <button
                className="nightSecondary"
                disabled={finish.locked}
                onClick={finish.cancel}
              >
                대기실로
              </button>
            )}
          </>
        ) : (
          <small>다음 판은 방장이 시작해요.</small>
        )}
      </div>
    </section>
  );
}

type Flight = Transfer & {
  dx: number;
  dy: number;
  x: number;
  y: number;
  delay: number;
  deed?: { x: number; y: number; dx: number; dy: number; city: string };
};
const billsInFlight = (counts: readonly number[]) => {
  const visible: number[] = [];
  for (let i = walletOrder.length - 1; i >= 0 && visible.length < 3; i--) {
    for (let k = 0; k < (counts[i] ?? 0) && visible.length < 3; k++)
      visible.push(i);
  }
  return visible.length ? visible : [0];
};
function NightCashMotion({
  view,
  s,
  stage,
}: {
  view: NightMarketView;
  s: LiveSnapshot;
  stage: RefObject<HTMLDivElement | null>;
}) {
  const seen = useRef<Set<string>>(new Set());
  const initialized = useRef(false);
  const lifetime = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(lifetime.current), []);
  const [flights, launch] = useState<Flight[]>([]);
  const [last, announce] = useState<Transfer>();
  useLayoutEffect(() => {
    const rows = view.history;
    const ids = seen.current;
    const fresh = rows.filter((e) => !ids.has(String(e.id)));
    rows.forEach((e) => ids.add(String(e.id)));
    if (!initialized.current || s.silent) {
      initialized.current = true;
      window.clearTimeout(lifetime.current);
      launch([]);
      return;
    }
    const element = stage.current;
    if (!element) return;
    const batch = fresh
      .filter(
        (e) =>
          e.amount !== undefined &&
          e.amount > 0 &&
          (e.notes?.some((n) => n > 0) ?? false),
      )
      .slice(-3);
    if (!batch.length) return;
    const frame = element.getBoundingClientRect();
    const rect = (selector: string) =>
      element.querySelector<HTMLElement>(selector)?.getBoundingClientRect();
    const point = (box: DOMRect | undefined) =>
      box
        ? {
            x: box.left - frame.left + box.width / 2,
            y: box.top - frame.top + box.height / 2,
          }
        : undefined;
    const bank = point(rect("[data-market-bank]")) ?? {
      x: frame.width * 0.41,
      y: frame.height * 0.44,
    };
    const wallet = point(rect("[data-market-wallet]")) ?? {
      x: frame.width * 0.22,
      y: frame.height * 0.86,
    };
    const dest = (seat: unknown) => {
      if (!isRealSeat(seat)) return bank;
      if (seat === s.me) return wallet;
      return (
        point(rect('[data-market-seat="' + seat + '"]')) ?? {
          x: frame.width * 0.9,
          y: frame.height * 0.29,
        }
      );
    };
    const reduced =
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.visibilityState === "hidden";
    const next = batch.map((e, i): Flight => {
      const a = dest(e.from),
        b = dest(e.to);
      const city = e.city !== undefined ? nightSpaces[e.city] : undefined;
      const owns =
        (e.kind === "purchase" || e.kind === "auction") &&
        city &&
        isRealSeat(e.actor);
      const edge = owns
        ? (point(
            rect(
              '[data-market-world-tile="' +
                e.city +
                '"],[data-market-tile="' +
                e.city +
                '"]',
            ),
          ) ?? bank)
        : bank;
      const receiver =
        owns && e.actor === s.me
          ? (point(rect("[data-market-deeds]")) ?? wallet)
          : dest(e.actor);
      return {
        id: String(e.id),
        from: e.from,
        to: e.to,
        amount: e.amount!,
        notes: e.notes ?? [],
        text: e.text,
        x: a.x,
        y: a.y,
        dx: b.x - a.x,
        dy: b.y - a.y,
        delay: i * 200,
        deed: owns
          ? {
              x: edge.x,
              y: edge.y,
              dx: receiver.x - edge.x,
              dy: receiver.y - edge.y,
              city: city.name,
            }
          : undefined,
      };
    });
    announce(next.at(-1));
    if (reduced) return;
    launch(next);
    window.clearTimeout(lifetime.current);
    lifetime.current = window.setTimeout(() => launch([]), 1450);
  }, [view.history, s.me, s.silent, stage]);
  return (
    <>
      <div className="nightMoneyFlightLayer" aria-hidden="true">
        {flights.map((f) => (
          <div
            key={f.id}
            data-money-id={f.id}
            data-money-from={isRealSeat(f.from) ? f.from : "bank"}
            data-money-to={isRealSeat(f.to) ? f.to : "bank"}
            data-money-amount={f.amount}
            className="nightMoneyGroup"
            style={
              {
                "--mx": f.x + "px",
                "--my": f.y + "px",
                "--tx": f.dx + "px",
                "--ty": f.dy + "px",
                "--flight-delay": f.delay + "ms",
              } as CSSProperties
            }
          >
            {billsInFlight(f.notes).map((note, i) => (
              <span
                className="nightMoneyNote"
                key={i}
                style={{ "--note-index": i } as CSSProperties}
              >
                <NightNote index={note} mini />
              </span>
            ))}
            <b className="nightMoneyTicket">
              {party(s, f.from)} → {party(s, f.to)} · {won(f.amount)}
            </b>
            {f.deed && (
              <span
                className="nightDeedFlight"
                style={
                  {
                    "--deed-x": f.deed.x + "px",
                    "--deed-y": f.deed.y + "px",
                    "--deed-tx": f.deed.dx + "px",
                    "--deed-ty": f.deed.dy + "px",
                  } as CSSProperties
                }
              >
                <Landmark size={15} /> {f.deed.city} 증서
              </span>
            )}
          </div>
        ))}
      </div>
      <span
        className="nightSr"
        role="status"
        aria-atomic="true"
        data-confirmed-cash-event={last?.id}
        data-confirmed-cash-from={last ? (last.from ?? "bank") : undefined}
        data-confirmed-cash-to={last ? (last.to ?? "bank") : undefined}
        data-confirmed-cash-amount={last?.amount}
      >
        {last
          ? party(s, last.from) +
            "에서 " +
            party(s, last.to) +
            ", " +
            won(last.amount) +
            ". " +
            last.text
          : ""}
      </span>
    </>
  );
}

export default function NightMarketSession({
  s,
  t,
  view,
  board,
  locked,
  move,
  finish,
}: {
  s: LiveSnapshot;
  t: Table;
  view: NightMarketView;
  board: string;
  locked: boolean;
  move: (key: string) => void;
  finish?: NightMarketFinish;
}) {
  const stage = useRef<HTMLDivElement>(null),
    opener = useRef<HTMLElement | null>(null),
    deeds = useRef<HTMLButtonElement>(null);
  const [inspect, setInspect] = useState<number | null>(null);
  const [routeOwner, setRouteOwner] = useState<number | null>(null);
  const [sheet, setSheet] = useState<"wallet" | "deeds">();
  const [resultMap, showResultMap] = useState(false);
  useLayoutEffect(() => {
    const panel = stage.current;
    if (!panel) return;
    const query = window.matchMedia("(min-width: 900px)");
    const room = panel.closest(".roomStage"),
      wrapper = panel.closest(".frame");
    let handle = 0;
    const measure = () => {
      cancelAnimationFrame(handle);
      handle = requestAnimationFrame(() => {
        if (!query.matches) {
          panel.style.removeProperty("--night-height");
          return;
        }
        const top =
          panel.getBoundingClientRect().top +
          (room?.classList.contains("immersive") ? 0 : window.scrollY);
        const available =
          (window.visualViewport?.height ?? window.innerHeight) -
          Math.max(0, top) -
          12;
        panel.style.setProperty(
          "--night-height",
          Math.max(374, Math.floor(available)) + "px",
        );
      });
    };
    const watcher = new ResizeObserver(measure);
    const roomTitle = room?.querySelector(".roomTitle"),
      account = wrapper?.querySelector(":scope > header");
    if (roomTitle) watcher.observe(roomTitle);
    if (account) watcher.observe(account);
    query.addEventListener("change", measure);
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
    measure();
    return () => {
      watcher.disconnect();
      cancelAnimationFrame(handle);
      query.removeEventListener("change", measure);
      window.removeEventListener("resize", measure);
      window.visualViewport?.removeEventListener("resize", measure);
    };
  }, []);
  function close() {
    setSheet(undefined);
    window.requestAnimationFrame(() =>
      opener.current?.focus({ preventScroll: true }),
    );
  }
  function reveal(which: "wallet" | "deeds", start?: HTMLElement) {
    opener.current = start ?? deeds.current;
    setSheet(which);
  }
  function send(key: string) {
    if (locked || !t.moves.some((m) => m.key === key)) return;
    move(key);
  }
  const owned = view.titles.filter((tile) => tile?.owner === s.me).length;
  const latest = view.history.at(-1);
  return (
    <section
      className="nightMarketTable"
      ref={stage}
      data-night-phase={view.phase}
      data-turn={t.turn}
      aria-label="세계 도시 보드"
    >
      <div className="nightMarketHall">
        <div className="nightMarketMap" id={board} tabIndex={-1}>
          <NightMarketScene
            market={view}
            players={s.players}
            active={t.turn}
            own={s.me}
            selectedTile={inspect ?? view.landed ?? null}
            routeOwner={routeOwner}
            onInspect={setInspect}
            onMove={send}
            silent={!!s.silent}
          />
          {t.result && !resultMap && (
            <Settlement
              accounting={() => reveal("wallet")}
              view={view}
              s={s}
              t={t}
              finish={finish}
              showMap={() => {
                showResultMap(true);
                requestAnimationFrame(() =>
                  document
                    .getElementById(board)
                    ?.focus({ preventScroll: true }),
                );
              }}
            />
          )}
        </div>
        <div className="nightMarketSidebar">
          <PlayerRail
            view={view}
            s={s}
            t={t}
            owner={routeOwner}
            setOwner={setRouteOwner}
          />
          {inspect !== null ? (
            <Inspection
              tileId={inspect}
              view={view}
              s={s}
              close={() => setInspect(null)}
            />
          ) : (
            <div className="nightSideNote">
              <MapPin size={17} aria-hidden />
              <p>
                {t.result
                  ? "마지막 도시와 소유지를 살펴볼 수 있어요."
                  : (latest?.text ??
                    "판 위 도시를 누르면 가격과 소유 정보를 볼 수 있어요.")}
              </p>
            </div>
          )}
        </div>
      </div>
      <div className="nightSeatDock">
        <section
          className="nightWallet"
          aria-label="내 지갑"
          data-market-wallet
        >
          <div className="nightWalletBalance">
            <small>보유 현금</small>
            <strong data-night-cash={view.wallets[s.me]}>
              {won(view.wallets[s.me])}
            </strong>
            <button
              type="button"
              ref={deeds}
              data-market-deeds
              aria-haspopup="dialog"
              onClick={(e) => reveal("deeds", e.currentTarget)}
            >
              <Landmark size={15} aria-hidden /> 내 도시 증서 {owned}장
            </button>
          </div>
          <button
            className="nightWalletOpen"
            type="button"
            aria-label="지갑 펼치기"
            aria-haspopup="dialog"
            aria-expanded={sheet === "wallet"}
            onClick={(e) => reveal("wallet", e.currentTarget)}
          >
            <NightNoteStacks counts={view.bills} />
            <ChevronUp size={14} className="nightWalletCaret" aria-hidden />
          </button>
        </section>
        {t.result && resultMap ? (
          <div className="nightCommandDock">
            <button
              className="nightPrimary"
              onClick={() => showResultMap(false)}
            >
              정산 다시 보기
            </button>
          </div>
        ) : (
          <CommandDock s={s} t={t} view={view} locked={locked} onMove={send} />
        )}
      </div>
      <NightCashMotion view={view} s={s} stage={stage} />
      {sheet === "wallet" && <WalletSheet s={s} view={view} close={close} />}
      {sheet === "deeds" && (
        <DetailSheet title="내 도시 증서" close={close}>
          <TitleList s={s} view={view} />
        </DetailSheet>
      )}
    </section>
  );
}
