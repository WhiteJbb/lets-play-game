import { containDialogTab } from "./dialog-keyboard.ts";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, LogOut, Pencil, X } from "lucide-react";
import { SeatAvatar } from "./seat-avatar.tsx";
import RankAccount from "./rank-profile.tsx";
import NicknameEditor from "./nickname-editor.tsx";
import AvatarEditor from "./avatar-editor.tsx";
import type { Account } from "./account-model.ts";
import "./account.css";

export function AccountDialog({
  account,
  inRoom,
  close,
  rankTab,
  rankVersion,
}: {
  account: Account;
  inRoom: boolean;
  close: () => void;
  rankTab?: "awards";
  rankVersion?: string;
}) {
  const [register, setRegister] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  const { data, error, busy, checking, update, clearError, refresh } = account;
  const profile = data?.profile;
  const showRegister = register && data?.registrationOpen;
  return (
    <dialog
      onKeyDown={containDialogTab}
      ref={dialog}
      className={
        "accountDialog shellSheet" + (profile ? " accountRankDialog" : "")
      }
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
          <details className="accountProfileEditor">
            <summary>
              <SeatAvatar
                avatar={data?.avatar}
                className="accountIdentityPhoto"
              />
              <span className="accountIdentityName">
                <small>플레이어</small>
                <strong>{profile.displayName}</strong>
              </span>
              <span className="accountEditLabel">
                <Pencil size={15} aria-hidden="true" /> 프로필 편집
                <ChevronDown size={16} aria-hidden="true" />
              </span>
            </summary>
            <div className="accountProfileFields">
              <AvatarEditor
                key={profile.username}
                avatar={data?.avatar}
                onSaved={account.applyAvatar}
              />
              <NicknameEditor
                key={profile.username}
                displayName={profile.displayName}
                onSaved={account.applyDisplayName}
              />
            </div>
          </details>
          <RankAccount
            key={profile.username}
            profile={profile}
            initialTab={rankTab}
            matchVersion={rankVersion}
          />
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
            계정 확인 중…
          </p>
        ) : (
          <button className="sheetAction" onClick={() => void refresh()}>
            다시 시도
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
            로그인하고 게임을 끝내면 전적이 남아요. 친구 방에는 계정 없이 들어갈
            수 있어요.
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
            <p className="accountHint">지금은 새 계정을 만들 수 없어요.</p>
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
                  친구 방에 들어갈 때 쓰는 6자리 방 코드와는 달라요.
                </span>
              </label>
            )}
            {error && (
              <p id="accountFormError" className="sheetError" role="alert">
                {error}
              </p>
            )}
            <button className="sheetAction wide" disabled={busy}>
              {busy ? "처리 중…" : showRegister ? "가입하기" : "로그인하기"}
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
