import { useEffect, useRef, useState } from "react";
import { ArrowRight, UserPlus, Users, X } from "lucide-react";
import { catalog, type Request, type Snapshot } from "../shared/games.ts";
import type {
  FriendCommand,
  FriendList,
  Invitation,
} from "../shared/friends.ts";
import "./friends.css";

type Props = {
  list: FriendList;
  room?: Snapshot;
  send: (request: Request) => void;
  locked: boolean;
  error: string;
};

export default function Friends({ list, room, send, locked, error }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [opened, setOpen] = useState(false);
  const [target, setTarget] = useState("");
  const [name, nickname] = useState(
    () => localStorage.getItem("hanpan.name") ?? "",
  );
  const [removing, remove] = useState("");
  const [requested, setRequested] = useState(false);
  const { friends, outgoing, incoming, invitations } = list;
  const pending = incoming.length + invitations.length;
  const waiting = room && !room.table;
  const full = room && room.players.length >= catalog[room.game].max;
  const online = friends.filter((f) => f.online).length;
  const invitation = invitations[0];
  const command = (friend: FriendCommand) => {
    setRequested(true);
    send({ kind: "friends", friend });
  };
  useEffect(() => {
    // Close only on a real room transition, never on invite delivery.
    dialog.current?.close();
    setOpen(false);
    remove("");
    nickname(localStorage.getItem("hanpan.name") ?? "");
  }, [room?.code, !!room?.table]);

  function show() {
    setRequested(false);
    setOpen(true);
    dialog.current?.showModal();
  }
  function offer(card: Invitation) {
    return (
      <div key={card.id} className="friendOffer">
        <div className="friendOfferTitle">
          <span className="friendSeal" aria-hidden>
            05
          </span>
          <div>
            <small>TABLE NO. 5 / INVITATION</small>
            <p>
              <strong>@{card.from}</strong> 님의 초대 ·{" "}
              {catalog[card.game].name}
            </p>
          </div>
        </div>
        {room ? (
          <p>현재 방에서 나간 후 입장할 수 있어요.</p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim() || locked) return;
              localStorage.setItem("hanpan.name", name.trim());
              setRequested(true);
              send({ kind: "acceptInvite", invitation: card.id, name });
            }}
          >
            <input
              className="sheetField"
              aria-label="초대 입장 닉네임"
              placeholder="닉네임"
              value={name}
              onChange={(e) => nickname(e.target.value)}
              maxLength={10}
              required
              autoComplete="nickname"
            />
            <button
              disabled={locked || !name.trim()}
              className="friendAction sheetAction"
            >
              수락하고 입장
            </button>
          </form>
        )}
        <div className="friendFoot">
          <span>초대 후 2분간 유효</span>
          <button
            disabled={locked}
            onClick={() => command({ action: "dismiss", invitation: card.id })}
          >
            초대 거절
          </button>
        </div>
      </div>
    );
  }
  return (
    <>
      <button
        ref={trigger}
        className="friendTrigger"
        aria-haspopup="dialog"
        onClick={show}
        aria-label={waiting ? "친구 초대" : "친구"}
      >
        <Users aria-hidden size={17} />
        <span>{waiting ? "친구 초대" : "친구"}</span>
        {pending > 0 ? (
          <b aria-label={`알림 ${pending}개`}>{pending}</b>
        ) : (
          online > 0 && <i aria-label={`온라인 ${online}명`}>{online}</i>
        )}
      </button>
      {!opened && !room && invitation && (
        <section className="friendToast" aria-label="받은 게임 초대">
          <span className="friendSeal" aria-hidden>
            05
          </span>
          <div className="friendToastNote" role="status">
            <strong>{catalog[invitation.game].name} 초대</strong>
            <small>
              {invitations.length === 1
                ? "@" + invitation.from
                : invitations.length + "개의 초대"}
            </small>
          </div>
          <button type="button" className="sheetAction" onClick={show}>
            초대 보기 <ArrowRight size={14} aria-hidden="true" />
          </button>
        </section>
      )}
      <dialog
        className="friendBook shellSheet"
        ref={dialog}
        aria-labelledby="friendHeading"
        onClose={() => {
          setOpen(false);
          remove("");
          requestAnimationFrame(() =>
            trigger.current?.focus({ preventScroll: true }),
          );
        }}
      >
        <div className="friendTitle">
          <h2 id="friendHeading">친구 명부</h2>
          <span>내 아이디 · @{list.username}</span>
          <button
            className="sheetClose"
            aria-label="친구 창 닫기"
            onClick={() => dialog.current?.close()}
          >
            <X size={20} />
          </button>
        </div>
        <div className="friendBody">
          {requested && error && (
            <p className="sheetError" role="alert">
              {error}
            </p>
          )}
          {opened && invitations.map(offer)}
          {incoming.length > 0 && (
            <>
              <h3>받은 친구 요청</h3>
              {incoming.map((username) => (
                <div key={username} className="friendRow">
                  <strong>@{username}</strong>
                  <button
                    className="friendAction sheetAction"
                    disabled={locked}
                    onClick={() => command({ action: "accept", username })}
                  >
                    수락
                  </button>
                  <button
                    disabled={locked}
                    onClick={() => command({ action: "decline", username })}
                  >
                    거절
                  </button>
                </div>
              ))}
            </>
          )}
          <h3>
            내 친구{" "}
            <span>
              온라인 {online} / {friends.length}
            </span>
          </h3>
          {friends.length > 0 && (
            <p>
              {waiting
                ? full
                  ? "방에 빈자리가 없어요."
                  : "지금 접속한 친구를 이 방으로 초대할 수 있어요."
                : room
                  ? "대기실에 돌아가면 초대할 수 있어요."
                  : "방에 들어가면 접속 중인 친구를 초대할 수 있어요."}
            </p>
          )}
          {!friends.length && (
            <p>
              아이디로 친구를 추가해 보세요. 서로 수락한 친구에게만 접속 상태가
              보여요.
            </p>
          )}
          {friends.map(({ username, online, invited }) => (
            <div key={username} className="friendRow">
              <div className="friendEntry">
                <span className="friendChip" aria-hidden>
                  {username[0].toUpperCase()}
                </span>
                <div>
                  <strong>@{username}</strong>
                  <small className={online ? "friendOnline" : ""}>
                    {online ? "온라인" : "오프라인"}
                  </small>
                </div>
              </div>
              {removing === username ? (
                <>
                  <button
                    className="friendDanger"
                    disabled={locked}
                    onClick={() => {
                      command({ action: "remove", username });
                      remove("");
                    }}
                  >
                    삭제 확인
                  </button>
                  <button onClick={() => remove("")}>취소</button>
                </>
              ) : (
                <>
                  {waiting && online && !full && (
                    <button
                      className="friendAction sheetAction"
                      disabled={locked || invited}
                      onClick={() => command({ action: "invite", username })}
                    >
                      {invited ? "초대 보냄" : "초대하기"}
                    </button>
                  )}
                  <button
                    aria-label={username + " 친구 삭제"}
                    onClick={() => remove(username)}
                  >
                    <X size={15} />
                  </button>
                </>
              )}
            </div>
          ))}
          <h3>친구 추가</h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const username = target.trim().replace(/^@/, "");
              if (locked || !username) return;
              command({ action: "add", username });
              setTarget("");
            }}
          >
            <input
              className="sheetField"
              aria-label="친구 아이디"
              value={target}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="off"
              maxLength={21}
              required
              placeholder="친구의 계정 아이디"
              onChange={(e) => setTarget(e.target.value)}
            />
            <button
              className="friendAction sheetAction"
              disabled={locked || !target.trim()}
            >
              <UserPlus size={16} />
              요청 보내기
            </button>
          </form>
          {outgoing.length > 0 && (
            <>
              <h3>보낸 친구 요청</h3>
              {outgoing.map((username) => (
                <div key={username} className="friendRow">
                  <strong>@{username}</strong>
                  <button
                    disabled={locked}
                    onClick={() => command({ action: "cancel", username })}
                  >
                    요청 취소
                  </button>
                </div>
              ))}
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
