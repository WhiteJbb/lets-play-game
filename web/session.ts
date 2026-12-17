import { useEffect, useState } from "react";
import { homeRoom, roomUrl } from "./room-location.ts";
import type { FriendList } from "../shared/friends.ts";
import type { Socket } from "socket.io-client";
import type { Request, Snapshot, Reply, Up, Down } from "../shared/games.ts";

export type LiveSnapshot = Snapshot & { silent?: boolean };
let socket: Socket<Down, Up> | undefined;
let pending: Promise<Socket<Down, Up>> | undefined;
const getSocket = () =>
  (pending ??= import("socket.io-client")
    .then(({ io }) => (socket = io({ autoConnect: false })))
    .catch((error) => {
      pending = undefined;
      throw error;
    }));

const cache = "hanpan.seat";
const updateTitle = (text: string) => {
  document.title = text;
};
export const invite = () =>
  new URLSearchParams(location.search).get("room")?.toUpperCase();
export function hasRoomSeat(code: string) {
  try {
    const seat = JSON.parse(sessionStorage.getItem(cache) ?? "null");
    return seat?.code === code && typeof seat.token === "string";
  } catch {
    return false;
  }
}
export const renewRoomSession = () => socket?.disconnect().connect();
export function useSession() {
  const [state, setState] = useState<LiveSnapshot>();
  const [friends, setFriends] = useState<FriendList>();
  const [online, setOnline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [entryIssue, setEntryIssue] = useState<Reply["entryIssue"]>();
  const [errorSource, setErrorSource] = useState<"table" | "friends">("table");
  function clear(reason = "") {
    sessionStorage.removeItem(cache);
    setState(undefined);
    setErrorSource("table");
    setEntryIssue(undefined);
    setError(reason);
    history.replaceState(null, "", location.pathname);
    updateTitle("TABLE NO. 5 · 친구랑 즐기는 테이블 게임");
  }
  function request(msg: Request, onReply?: (reply: Reply) => void) {
    if (!socket?.connected || busy) {
      onReply?.({ error: "연결된 뒤 다시 시도해 주세요." });
      return;
    }
    setErrorSource(
      msg.kind === "friends" || msg.kind === "acceptInvite"
        ? "friends"
        : "table",
    );
    setError("");
    setEntryIssue(undefined);
    setBusy(true);
    const rev = state?.rev;
    socket
      .timeout(6000)
      .emit("request", { ...msg, rev }, (err, reply: Reply) => {
        setBusy(false);
        if (err) {
          const error = "연결이 지연돼요. 상태를 다시 맞추는 중입니다.";
          setError(error);
          onReply?.({ error });
          socket?.disconnect().connect();
          return;
        }
        if (reply.error) {
          if (reply.reauth) reauth(reply.error);
          else if (msg.kind === "resume") clear(reply.error);
          else {
            setError(reply.error);
            setEntryIssue(reply.entryIssue);
          }
          onReply?.(reply);
          return;
        }
        if (msg.kind === "leave") clear();
        if (reply.token && reply.code) {
          sessionStorage.setItem(
            cache,
            JSON.stringify({ code: reply.code, token: reply.token }),
          );
          // Reloading or reconnecting while explicitly browsing Home restores
          // the seat without redirecting the visible page back into the match.
          if (msg.kind !== "resume" || homeRoom() !== reply.code)
            history.replaceState(null, "", roomUrl(reply.code));
          const seatName = reply.recoveredName ?? msg.name;
          if (seatName) {
            try {
              localStorage.setItem(
                "hanpan.name",
                seatName.trim().normalize("NFC"),
              );
            } catch {
              // Playing is still possible when local preferences are blocked.
            }
          }
        }
        onReply?.(reply);
      });
  }
  function reauth(reason: string) {
    setState(undefined);
    setBusy(false);
    setErrorSource("table");
    setEntryIssue(undefined);
    setError(reason);
  }
  useEffect(() => {
    let cancelled = false;
    let first = true;
    let current: typeof socket;
    // The lobby paints before downloading the realtime client, but invitation
    // links and sign-in use the same connection once it is available.
    const paint = window.requestAnimationFrame(() => {
      void getSocket()
        .then((live) => {
          if (cancelled) return;
          current = live;
          live.on("state", (s) => {
            setState({ ...s, silent: first });
            first = false;
            setError("");
            setEntryIssue(undefined);
            updateTitle(
              (s.table?.turn === s.me && !s.table.result ? "내 차례! · " : "") +
                "TABLE NO. 5 · " +
                s.code,
            );
          });
          live.on("seatAvatars", ({ code, rev, avatars }) => {
            setState((state) =>
              state && state.code === code && state.rev === rev
                ? {
                    ...state,
                    players: state.players.map((p, i) => ({
                      ...p,
                      avatar: avatars[i] ?? undefined,
                    })),
                  }
                : state,
            );
          });
          live.on("friends", (list) => {
            setFriends(list ?? undefined);
            if (!list) window.dispatchEvent(new Event("table:session-ended"));
          });
          live.on("gone", (reason) => clear(reason));
          live.on("reauth", reauth);
          live.on("connect", () => {
            first = true;
            setOnline(true);
            setBusy(false);
            const code = invite();
            try {
              const saved = JSON.parse(sessionStorage.getItem(cache) ?? "null");
              if (saved && (!code || code === saved.code))
                request({
                  kind: "resume",
                  code: saved.code,
                  token: saved.token,
                });
            } catch {
              sessionStorage.removeItem(cache);
            }
          });
          live.on("disconnect", () => {
            first = true;
            setOnline(false);
            setFriends(undefined);
            setBusy(false);
          });
          live.connect();
        })
        .catch(() => {
          if (!cancelled) {
            setErrorSource("table");
            setError("연결을 시작하지 못했어요. 페이지를 새로고침해 주세요.");
          }
        });
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(paint);
      current?.off().close();
    };
  }, []);
  return {
    state,
    online,
    busy,
    error,
    errorSource,
    entryIssue,
    request,
    friends,
  };
}
