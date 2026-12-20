import { lazy, Suspense, useEffect, useState } from "react";
import {
  RefreshCw,
  ArrowLeft,
  ShieldCheck,
  Users,
  Monitor,
  CircleDot,
} from "lucide-react";
import type { AdminStatus } from "../shared/admin-status.ts";
import { catalog } from "../shared/games.ts";
import { useAccount } from "./account-model.ts";
import { Brand } from "./brand.tsx";
import "./admin-status.css";
const AccountDialog = lazy(() =>
  import("./account.tsx").then((m) => ({ default: m.AccountDialog })),
);
const time = (value: number) =>
  new Intl.DateTimeFormat("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(value);
const phaseNames = {
  waiting: "대기 중",
  playing: "플레이 중",
  finished: "종료",
};

export function AdminStatusPage() {
  const account = useAccount();
  const [login, setLogin] = useState(false);
  const [data, setData] = useState<AdminStatus>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [denied, setDenied] = useState(false);
  const allowed = account.data?.profile?.role === "admin";
  useEffect(() => {
    setData(undefined);
    setDenied(false);
    setError("");
    if (!allowed) return;
    let alive = true,
      pending = false;
    let controller: AbortController | undefined;
    let deadline: ReturnType<typeof setTimeout> | undefined;
    async function check() {
      if (!alive || pending || document.hidden) return;
      pending = true;
      setBusy(true);
      controller = new AbortController();
      deadline = setTimeout(() => controller?.abort(), 8000);
      try {
        const response = await fetch("/api/admin/status", {
          cache: "no-store",
          credentials: "same-origin",
          signal: controller.signal,
        });
        if (!alive) return;
        if (response.status === 401 || response.status === 403) {
          setData(undefined);
          setDenied(true);
          setError("관리자 권한을 다시 확인해 주세요.");
          return;
        }
        if (!response.ok) throw new Error();
        const result = (await response.json()) as AdminStatus;
        if (alive) {
          setData(result);
          setDenied(false);
          setError("");
        }
      } catch {
        if (alive)
          setError(
            "최신 현황을 받지 못했어요. 아래 정보만 보고 재시작하지 마세요.",
          );
      } finally {
        clearTimeout(deadline);
        pending = false;
        if (alive) setBusy(false);
      }
    }
    void check();
    const timer = setInterval(() => void check(), 5000);
    const visible = () => {
      if (!document.hidden) void check();
    };
    document.addEventListener("visibilitychange", visible);
    return () => {
      alive = false;
      clearInterval(timer);
      clearTimeout(deadline);
      controller?.abort();
      document.removeEventListener("visibilitychange", visible);
    };
  }, [allowed, refresh]);
  const totals = data?.totals;
  const danger =
    !!totals &&
    (totals.playing > 0 ||
      totals.pendingResults > 0 ||
      totals.reconnectingSeats > 0);
  return (
    <div className="opsPage">
      <header className="opsHeader">
        <Brand onHome={() => {}} />
        <span>
          <ShieldCheck size={16} />
          운영 현황
        </span>
        <a href="/">
          <ArrowLeft size={16} /> 게임으로
        </a>
      </header>
      <main className="opsMain">
        <div className="opsHeading">
          <div>
            <p className="opsEyebrow">TABLE NO. 5 / OPERATIONS</p>
            <h1>지금 테이블에서는</h1>
            <p>서버를 내리기 전에, 함께 플레이 중인 사람들을 확인하세요.</p>
          </div>
          <button
            onClick={() => setRefresh((n) => n + 1)}
            disabled={!allowed || busy}
            className="opsRefresh"
          >
            <RefreshCw size={16} /> 새로고침
          </button>
        </div>
        {!allowed || denied ? (
          <section className="opsGate">
            <ShieldCheck size={32} />
            <h2>
              {account.checking ? "계정 확인 중…" : "관리자 전용 화면이에요"}
            </h2>
            <p>관리자 계정으로 로그인하면 접속 현황과 게임방을 볼 수 있어요.</p>
            <button onClick={() => setLogin(true)}>계정 확인 / 로그인</button>
          </section>
        ) : (
          <>
            <div className="opsFresh" role="status">
              {data
                ? `${time(data.checkedAt)} 기준 · 화면이 열려 있을 때 5초마다 갱신`
                : "현황을 불러오는 중…"}
              {busy && data ? " · 확인 중" : ""}
            </div>
            {error && (
              <p role="alert" className="opsError">
                {error}
              </p>
            )}
            {data && (
              <>
                <section
                  className={"opsNotice " + (danger ? "hasGames" : "")}
                  aria-label="재시작 전 확인"
                >
                  <CircleDot size={24} />
                  <div>
                    <strong>
                      {danger
                        ? "재시작 전 확인이 필요해요"
                        : "현재 진행 중인 게임은 없어요"}
                    </strong>
                    <p>
                      {totals!.playing
                        ? `진행 중 ${totals!.playing}개 방. 재시작하면 진행 상황을 복구할 수 없어요.`
                        : "대기실도 재시작하면 사라져요. 이용 중인 사람에게 먼저 알려 주세요."}
                      {totals!.pendingResults > 0
                        ? ` 전적 처리 대기 ${totals!.pendingResults}건.`
                        : ""}
                      {totals!.reconnectingSeats > 0
                        ? ` 재접속 대기 ${totals!.reconnectingSeats}자리.`
                        : ""}
                    </p>
                  </div>
                </section>
                <section className="opsNumbers" aria-label="접속 요약">
                  <div>
                    <Users size={20} />
                    <strong>{totals!.members}</strong>
                    <span>접속 회원 계정</span>
                    <small>같은 계정의 여러 탭은 1명</small>
                  </div>
                  <div>
                    <Monitor size={20} />
                    <strong>{totals!.guestConnections}</strong>
                    <span>게스트 연결</span>
                    <small>탭 단위 · 실제 인원과 다를 수 있어요</small>
                  </div>
                  <div>
                    <CircleDot size={20} />
                    <strong>
                      {totals!.playing}
                      <i> / {totals!.rooms}</i>
                    </strong>
                    <span>진행 중 / 전체 방</span>
                    <small>
                      총 {totals!.connections}개 연결 · 회원{" "}
                      {totals!.memberConnections}개
                    </small>
                  </div>
                </section>
                <section className="opsRooms">
                  <div className="opsSectionTitle">
                    <h2>
                      게임방 <small>{data.rooms.length}</small>
                    </h2>
                    <span>게임 중 → 대기실 → 종료</span>
                  </div>
                  {!data.rooms.length ? (
                    <p className="opsEmpty">열려 있는 테이블이 없어요.</p>
                  ) : (
                    <div className="opsRoomList">
                      {[...data.rooms]
                        .sort(
                          (a, b) =>
                            ({ playing: 0, waiting: 1, finished: 2 })[a.phase] -
                            { playing: 0, waiting: 1, finished: 2 }[b.phase],
                        )
                        .map((room) => (
                          <article className="opsRoom" key={room.label}>
                            <div className="opsRoomTitle">
                              <span className={"opsPhase " + room.phase}>
                                {phaseNames[room.phase]}
                              </span>
                              <h3>{catalog[room.game].name}</h3>
                              <small>{room.label}</small>
                            </div>
                            <div className="opsOccupancy">
                              <strong>
                                {room.connected}
                                <span> / {room.seats}</span>
                              </strong>
                              <span>연결된 자리</span>
                            </div>
                            <p className="opsRoster">
                              {room.players.map((p, i) => (
                                <span
                                  key={i}
                                  className={p.online ? "" : "away"}
                                >
                                  {p.name}
                                  {p.kind === "guest" ? " · 게스트" : ""}
                                  {!p.online ? " · 연결 끊김" : ""}
                                </span>
                              ))}
                            </p>
                            <footer>
                              생성 {time(room.createdAt)} · 마지막 변경{" "}
                              {time(room.updatedAt)}
                              {room.reconnecting > 0
                                ? ` · 복귀 대기 ${room.reconnecting}`
                                : ""}
                            </footer>
                          </article>
                        ))}
                    </div>
                  )}
                </section>
                <section className="opsPeople">
                  <div className="opsSectionTitle">
                    <h2>현재 접속</h2>
                    <span>로비를 포함한 게임 연결</span>
                  </div>
                  {!data.people.length ? (
                    <p className="opsEmpty">게임에 연결된 사람이 없어요.</p>
                  ) : (
                    <div className="opsPersonList">
                      {data.people.map((p, i) => (
                        <div className="opsPerson" key={i}>
                          <Users size={18} />
                          <div>
                            <strong>{p.label}</strong>
                            <small>
                              {p.username ? `@${p.username}` : "게스트 연결"}
                              {p.connections > 1
                                ? ` · ${p.connections}개 탭/기기`
                                : ""}
                            </small>
                          </div>
                          <span>{p.rooms.join(", ") || "로비"}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
                <p className="opsFootnote">
                  게임 서버 시작:{" "}
                  {new Date(data.startedAt).toLocaleString("ko-KR")}
                  <br />
                  연결된 브라우저 기준이며 오프라인 회원은 표시하지 않아요. 이
                  운영 화면 자체는 게임 연결 수에 포함되지 않아요. 방 번호는 이
                  서버 실행 중에만 유지되는 표시용 번호예요.
                </p>
              </>
            )}
          </>
        )}
      </main>
      {login && (
        <Suspense fallback={null}>
          <AccountDialog
            account={account}
            inRoom={false}
            close={() => {
              setLogin(false);
              setRefresh((n) => n + 1);
              void account.refresh();
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
