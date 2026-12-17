import { useEffect, useRef, useState } from "react";
import { BadgeCheck, LogOut, X } from "lucide-react";
import {
  outcomeLabels,
  outcomes,
  rewards,
  tiers,
  xpTotal,
} from "../shared/account.ts";
import type { Counts, Profile } from "../shared/account.ts";
import { catalog, ids } from "../shared/games.ts";
import type { Account } from "./account-model.ts";
import "./account.css";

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
  const { data, error, busy, checking, update, clearError, refresh } = account;
  const profile = data?.profile;
  const showRegister = register && data?.registrationOpen;
  return (
    <dialog
      ref={dialog}
      className="accountDialog shellSheet"
      aria-labelledby="accountHeading"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="accountHead">
        <div>
          <h2 id="accountHeading">
            {profile ? "내 전적" : "TABLE NO. 5 계정"}
          </h2>
          {profile && (
            <p>
              @{profile.username}
              {profile.role === "admin" ? " · 관리자" : ""}
            </p>
          )}
        </div>
        <button
          type="button"
          className="sheetClose"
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
        checking ? (
          <p className="accountHint" role="status">
            계정 상태 확인 중…
          </p>
        ) : (
          <button className="sheetAction" onClick={() => void refresh()}>
            계정 상태 다시 불러오기
          </button>
        )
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
            aria-describedby={error ? "accountFormError" : undefined}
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
                className="sheetField"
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
                className="sheetField"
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
                  className="sheetField"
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
            {error && (
              <p id="accountFormError" className="sheetError" role="alert">
                {error}
              </p>
            )}
            <button className="sheetAction wide" disabled={busy}>
              {busy
                ? "처리 중…"
                : showRegister
                  ? "가입하고 시작하기"
                  : "계정으로 로그인"}
            </button>
          </form>
        </>
      )}
      {error && (!data?.enabled || profile) && (
        <p className="sheetError" role="alert">
          {error}
        </p>
      )}
    </dialog>
  );
}
