import { useCallback, useEffect, useRef, useState } from "react";
import { BadgeCheck, LogOut, UserRound, X } from "lucide-react";
import {
  outcomeLabels,
  outcomes,
  rewards,
  tiers,
  xpTotal,
} from "../shared/account.ts";
import type { AccountResponse, Counts, Profile } from "../shared/account.ts";
import { catalog, ids } from "../shared/games.ts";
import { renewRoomSession } from "./session.ts";

export function useAccount() {
  const [data, setData] = useState<AccountResponse>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++revision.current;
    try {
      const res = await fetch("/api/account", { cache: "no-store" });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as AccountResponse;
      if (id === revision.current) {
        setData(data);
        setError("");
      }
    } catch {
      if (id === revision.current) setError("계정 정보를 불러오지 못했어요.");
    }
  }, []);
  useEffect(() => {
    void refresh();
    const refreshVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", refreshVisible);
    return () =>
      document.removeEventListener("visibilitychange", refreshVisible);
  }, [refresh]);

  async function update(
    kind: "login" | "register" | "logout",
    values?: { username: string; password: string; inviteCode?: string },
  ) {
    if (busy) return;
    setBusy(true);
    setError("");
    revision.current++;
    try {
      const res = await fetch("/api/" + kind, {
        method: "POST",
        ...(values
          ? {
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(values),
            }
          : {}),
      });
      const response = (await res.json()) as AccountResponse & {
        error?: string;
      };
      if (!res.ok) {
        setError(response.error ?? "계정 요청을 처리하지 못했어요.");
        return;
      }
      revision.current++;
      setData(response);
      renewRoomSession();
    } catch {
      setError("서버에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }
  return { data, error, busy, refresh, update, clearError: () => setError("") };
}
type Account = ReturnType<typeof useAccount>;

const total = ({ win, draw, loss }: Counts) => win + draw + loss;
const record = ({ win, draw, loss }: Counts) =>
  win + "승 " + draw + "무 " + loss + "패";
const date = new Intl.DateTimeFormat("ko", {
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
});

function Stats({ profile }: { profile: Profile }) {
  const { stats, byGame, recent } = profile;
  const xp = xpTotal(stats);
  const index = tiers.findLastIndex((tier) => xp >= tier.xp);
  const tier = tiers[index];
  const next = tiers[index + 1];
  const played = ids.filter((id) => byGame[id]);
  return (
    <>
      <section className="tierCard" aria-label="활동 티어">
        <div>
          <p className="tierLabel">
            <BadgeCheck size={17} /> 활동 티어
          </p>
          <h3>{tier.name}</h3>
        </div>
        <strong>{xp} XP</strong>
        {next && (
          <progress
            aria-label="다음 티어까지"
            value={xp - tier.xp}
            max={next.xp - tier.xp}
          />
        )}
        <p>
          {next
            ? next.name + "까지 " + (next.xp - xp) + " XP"
            : "최고 활동 티어에 도달했어요."}
        </p>
      </section>
      <div className="profileTotals">
        <div>
          <strong>{total(stats)}</strong>
          <span>완료</span>
        </div>
        {outcomes.map((state) => (
          <div key={state}>
            <strong>{stats[state]}</strong>
            <span>{outcomeLabels[state]}</span>
          </div>
        ))}
      </div>
      <div className="profileLists">
        <section>
          <h3>게임별 전적</h3>
          {!played.length && <p>아직 기록된 판이 없어요.</p>}
          {played.length > 0 && (
            <ul>
              {played.map((id) => (
                <li key={id}>
                  <span>{catalog[id].name}</span>
                  <b>{record(byGame[id]!)}</b>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          <h3>최근 12판</h3>
          {!recent.length && <p>로그인하고 한 판을 끝내면 여기에 표시돼요.</p>}
          {recent.length > 0 && (
            <ul>
              {recent.map(({ game, outcome, endedAt }, i) => (
                <li key={i}>
                  <span>
                    {catalog[game].name}
                    <small>{date.format(endedAt)}</small>
                  </span>
                  <b className={"outcome-" + outcome}>
                    {outcomeLabels[outcome]}
                  </b>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <details className="rules tierRules">
        <summary>전적과 티어는 어떻게 쌓이나요?</summary>
        <ul>
          <li>
            계정으로 입장해 끝까지 진행된 판만 기록해요. 게스트가 낀 판도
            로그인한 참여자만 기록돼요.
          </li>
          <li>
            공동 1위는 무승부, 그 외 순위는 패배예요. 블랙잭은 각자 딜러와
            비교해요.
          </li>
          <li>
            승 +{rewards.win}, 무 +{rewards.draw}, 패 +{rewards.loss} XP.{" "}
            {tiers.map((item) => item.name + " " + item.xp).join(" · ")} XP.
          </li>
          <li>
            실력 등급이나 순위표가 아닌 내 활동 배지예요. 현금이나 게임 칩으로
            바뀌지 않아요.
          </li>
        </ul>
      </details>
    </>
  );
}
export function AccountDialog({
  account,
  inRoom,
  close,
}: {
  account: Account;
  inRoom: boolean;
  close: () => void;
}) {
  const [register, setRegister] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const { data, error, busy, update, clearError, refresh } = account;
  const profile = data?.profile;
  const showRegister = register && data?.registrationOpen;
  return (
    <dialog
      ref={dialog}
      className="panel accountDialog"
      aria-labelledby="accountHeading"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="accountHead">
        <div>
          <small>HANPAN GAME CLUB</small>
          <h2 id="accountHeading">{profile ? "내 전적" : "한판 계정"}</h2>
          {profile && (
            <p>
              @{profile.username}
              {profile.role === "admin" ? " · 관리자" : ""}
            </p>
          )}
        </div>
        <button
          type="button"
          className="ghost accountClose"
          aria-label="계정 창 닫기"
          onClick={close}
        >
          <X size={22} />
        </button>
      </div>
      {profile ? (
        <>
          <Stats profile={profile} />
          <button
            className="ghost accountLogout"
            type="button"
            disabled={busy || inRoom}
            onClick={() => {
              setRegister(false);
              void update("logout");
            }}
          >
            <LogOut size={16} /> 로그아웃
          </button>
          {inRoom && (
            <p className="accountHint">방을 나간 뒤 로그아웃할 수 있어요.</p>
          )}
        </>
      ) : !data ? (
        <button className="light" onClick={() => void refresh()}>
          계정 상태 다시 불러오기
        </button>
      ) : !data.enabled ? (
        <p className="accountHint">
          로그인은 HTTPS 주소나 이 컴퓨터의 localhost에서 사용해 주세요.
          게스트로는 지금도 플레이할 수 있어요.
        </p>
      ) : (
        <>
          <p className="accountHint">
            계정으로 방에 들어가면 내 전적과 활동 티어가 쌓여요. 가입 없이
            게스트로도 플레이할 수 있어요.
          </p>
          <div className="tabs" aria-label="계정 모드">
            <button
              aria-pressed={!showRegister}
              type="button"
              disabled={busy}
              onClick={() => {
                setRegister(false);
                clearError();
                form.current?.reset();
              }}
            >
              로그인
            </button>
            <button
              aria-pressed={!!showRegister}
              type="button"
              disabled={busy || !data.registrationOpen}
              onClick={() => {
                setRegister(true);
                clearError();
                form.current?.reset();
              }}
            >
              회원가입
            </button>
          </div>
          {!data.registrationOpen && (
            <p className="accountHint">지금은 회원가입이 닫혀 있어요.</p>
          )}
          <form
            ref={form}
            onSubmit={(e) => {
              e.preventDefault();
              const values = new FormData(e.currentTarget);
              void update(showRegister ? "register" : "login", {
                username: String(values.get("username") ?? ""),
                password: String(values.get("password") ?? ""),
                ...(showRegister && {
                  inviteCode: String(values.get("inviteCode") ?? ""),
                }),
              });
            }}
          >
            <label>
              아이디
              <input
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="영문·숫자·밑줄 3~20자"
                pattern="[A-Za-z0-9_]{3,20}"
                minLength={3}
                maxLength={20}
                required
              />
            </label>
            <label>
              비밀번호
              <input
                name="password"
                type="password"
                autoComplete={
                  showRegister ? "new-password" : "current-password"
                }
                placeholder="12자 이상"
                minLength={12}
                maxLength={128}
                required
              />
            </label>
            {showRegister && (
              <label>
                가입 초대 코드
                <input
                  name="inviteCode"
                  type="password"
                  autoComplete="off"
                  maxLength={128}
                  placeholder="운영자에게 받은 가입 초대 코드"
                  required
                />
                <span className="accountHint">
                  게임방에 입장할 때 쓰는 6자리 코드와는 달라요.
                </span>
              </label>
            )}
            <button className="primary wide" disabled={busy}>
              {busy
                ? "처리 중…"
                : showRegister
                  ? "가입하고 시작하기"
                  : "계정으로 로그인"}
            </button>
          </form>
        </>
      )}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
    </dialog>
  );
}
export function AccountButton({
  active,
  open,
}: {
  active: boolean;
  open: () => void;
}) {
  return (
    <button className="accountButton" onClick={open}>
      <UserRound size={17} />
      {active ? "내 전적" : "로그인"}
    </button>
  );
}
