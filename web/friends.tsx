import { useEffect, useRef, useState } from "react";
import { ArrowRight, UserPlus, Users, X } from "lucide-react";
import {
  catalog,
  type Reply,
  type Request,
  type Snapshot,
} from "../shared/games.ts";
import type {
  FriendCommand,
  FriendList,
  Invitation,
} from "../shared/friends.ts";
import "./friends.css";

type Props = {
  list: FriendList;
  room?: Snapshot;
  send: (request: Request, onReply?: (reply: Reply) => void) => void;
  inviteAnchor?: HTMLButtonElement;
  clearInviteAnchor: () => void;
  locked: boolean;
  error: string;
};

export default function Friends({
  list,
  room,
  send,
  locked,
  error,
  inviteAnchor,
  clearInviteAnchor,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const initiatingButton = useRef<HTMLButtonElement>(null);
  const addField = useRef<HTMLInputElement>(null);
  const [inviteOnly, setInviteOnly] = useState(false);
  const [targetError, setTargetError] = useState("");
  const [opened, setOpen] = useState(false);
  const [target, setTarget] = useState("");
  const [name, nickname] = useState(
    () => localStorage.getItem("hanpan.name") ?? "",
  );
  const [removing, remove] = useState("");
  const [requested, setRequested] = useState(false);
  const { friends, outgoing, incoming, invitations } = list;
  const pending = incoming.length + invitations.length;
  const waiting = !!room && !room.table;
  const canOpenSeatInvite = waiting && room.me === room.host;
  const present = new Set(room?.seatedFriends);
  const available = friends.filter(
    (friend) => friend.online && !present.has(friend.username),
  );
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

  useEffect(() => {
    if (!inviteAnchor || !canOpenSeatInvite || full || dialog.current?.open)
      return;
    initiatingButton.current = inviteAnchor;
    setInviteOnly(true);
    setRequested(false);
    setOpen(true);
    dialog.current?.showModal();
  }, [inviteAnchor, canOpenSeatInvite, full]);

  function show(anchor: HTMLButtonElement) {
    initiatingButton.current = anchor;
    setInviteOnly(false);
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
            <small>게임 초대</small>
            <p>
              <strong>@{card.from}</strong> 님이 초대했어요 ·{" "}
              {catalog[card.game].name}
            </p>
          </div>
        </div>
        {room ? (
          <p>지금 방에서 나가면 이 초대에 응할 수 있어요.</p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim() || locked) return;
              setRequested(true);
              send({ kind: "acceptInvite", invitation: card.id, name });
            }}
          >
            <input
              className="sheetField"
              aria-label="입장할 때 쓸 닉네임"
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
              입장하기
            </button>
          </form>
        )}
        <div className="friendFoot">
          <span>초대는 2분 뒤 만료돼요.</span>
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
        onClick={(event) => show(event.currentTarget)}
        aria-label="친구"
      >
        <Users aria-hidden size={17} />
        <span>친구</span>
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
          <button
            type="button"
            className="sheetAction"
            onClick={(event) => show(event.currentTarget)}
          >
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
          clearInviteAnchor();
          const anchor = initiatingButton.current;
          requestAnimationFrame(() => {
            if (document.querySelector("dialog[open]")) return;
            (anchor?.isConnected ? anchor : trigger.current)?.focus({
              preventScroll: true,
            });
          });
        }}
      >
        <div className="friendTitle">
          <h2 id="friendHeading">{inviteOnly ? "친구 초대" : "친구"}</h2>
          {!inviteOnly && <span>내 아이디 @{list.username}</span>}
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
          {!inviteOnly && opened && invitations.map(offer)}
          {!inviteOnly && incoming.length > 0 && (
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
              {inviteOnly
                ? "초대 가능 " + available.length
                : "온라인 " + online + " / " + friends.length}
            </span>
          </h3>
          {!inviteOnly && friends.length > 0 && (
            <p>
              {waiting
                ? full
                  ? "빈자리가 없어요."
                  : "접속 중인 친구를 초대할 수 있어요."
                : room
                  ? "대기실에서 친구를 초대할 수 있어요."
                  : "방에 들어간 뒤 친구를 초대할 수 있어요."}
            </p>
          )}
          {!inviteOnly && !friends.length && (
            <p>친구 아이디로 요청을 보내세요. 친구에게만 접속 상태가 보여요.</p>
          )}
          {inviteOnly && (!available.length || full) && (
            <p className="inviteEmpty">
              {full
                ? "빈자리가 없어요."
                : !friends.length
                  ? "아직 추가한 친구가 없어요. 대기실에서 초대 링크를 복사해 보내세요."
                  : online
                    ? "접속 중인 친구들은 이미 이 방에 있어요. 다른 친구에게는 초대 링크를 보내세요."
                    : "지금 접속 중인 친구가 없어요. 대기실에서 초대 링크를 복사해 보내세요."}
            </p>
          )}
          {(inviteOnly ? available : friends).map(
            ({ username, online, invited }) => (
              <div key={username} className="friendRow">
                <div className="friendEntry">
                  <span className="friendChip" aria-hidden>
                    {username[0].toUpperCase()}
                  </span>
                  <div>
                    <strong>@{username}</strong>
                    <small className={online ? "friendOnline" : ""}>
                      {present.has(username)
                        ? "이 방에 있음"
                        : online
                          ? "온라인"
                          : "오프라인"}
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
                      친구 삭제
                    </button>
                    <button onClick={() => remove("")}>취소</button>
                  </>
                ) : (
                  <>
                    {waiting && online && !full && !present.has(username) && (
                      <button
                        className="friendAction sheetAction"
                        disabled={locked || invited}
                        onClick={() => command({ action: "invite", username })}
                      >
                        {invited ? "초대 보냄" : "초대하기"}
                      </button>
                    )}
                    {!inviteOnly && (
                      <button
                        aria-label={username + " 친구 삭제"}
                        onClick={() => remove(username)}
                      >
                        <X size={15} />
                      </button>
                    )}
                  </>
                )}
              </div>
            ),
          )}
          {!inviteOnly && (
            <>
              <h3>친구 추가</h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const username = target.trim().replace(/^@/, "");
                  if (locked || !username) return;
                  setRequested(false);
                  setTargetError("");
                  send(
                    { kind: "friends", friend: { action: "add", username } },
                    (reply) => {
                      if (reply.error) {
                        setTargetError(reply.error);
                        addField.current?.focus();
                      } else
                        setTarget((current) =>
                          current.trim().replace(/^@/, "") === username
                            ? ""
                            : current,
                        );
                    },
                  );
                }}
              >
                <input
                  className="sheetField"
                  aria-label="친구 아이디"
                  ref={addField}
                  aria-invalid={!!targetError}
                  aria-describedby={
                    targetError ? "friendTargetError" : undefined
                  }
                  value={target}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoComplete="off"
                  maxLength={21}
                  required
                  placeholder="친구 아이디"
                  onChange={(e) => {
                    setTarget(e.target.value);
                    setTargetError("");
                  }}
                />
                <button
                  className="friendAction sheetAction"
                  disabled={locked || !target.trim()}
                >
                  <UserPlus size={16} />
                  요청 보내기
                </button>
              </form>
              {targetError && (
                <p className="sheetError" id="friendTargetError" role="alert">
                  {targetError}
                </p>
              )}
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
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
