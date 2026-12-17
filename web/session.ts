import { useEffect, useState } from "react";
import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import type { Request, Snapshot, Reply, Up, Down } from "../shared/games.ts";

const socket: Socket<Down, Up> = io({ autoConnect: false });
const cache = "hanpan.seat";
export const invite = new URLSearchParams(location.search)
  .get("room")
  ?.toUpperCase();
const title = () => document.querySelector("title")!;
export function useSession() {
  const [state, setState] = useState<Snapshot>();
  const [online, setOnline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  function clear(reason = "") {
    sessionStorage.removeItem(cache);
    setState(undefined);
    setError(reason);
    history.replaceState(null, "", location.pathname);
    title().textContent = "한판 · 친구들과 즐기는 테이블 게임";
  }
  function request(msg: Request) {
    if (!socket.connected || busy) return;
    setError("");
    setBusy(true);
    const rev = state?.rev;
    socket
      .timeout(6000)
      .emit("request", { ...msg, rev }, (err, reply: Reply) => {
        setBusy(false);
        if (err) {
          setError("연결이 지연돼요. 상태를 다시 맞추는 중입니다.");
          socket.disconnect().connect();
          return;
        }
        if (reply.error) {
          if (msg.kind === "resume") clear(reply.error);
          else setError(reply.error);
          return;
        }
        if (msg.kind === "leave") clear();
        if (reply.token && reply.code) {
          sessionStorage.setItem(
            cache,
            JSON.stringify({ code: reply.code, token: reply.token }),
          );
          history.replaceState(null, "", "?room=" + reply.code);
        }
      });
  }
  useEffect(() => {
    socket.on("state", (s) => {
      setState(s);
      setError("");
      title().textContent =
        (s.table?.turn === s.me && !s.table.result ? "내 차례! · " : "") +
        "한판 " +
        s.code;
    });
    socket.on("gone", (reason) => clear(reason));
    socket.on("connect", () => {
      setOnline(true);
      setBusy(false);
      const saved = JSON.parse(sessionStorage.getItem(cache) ?? "null");
      const code = new URLSearchParams(location.search)
        .get("room")
        ?.toUpperCase();
      if (saved && (!code || code === saved.code))
        request({ kind: "resume", ...saved });
    });
    socket.on("disconnect", () => {
      setOnline(false);
      setBusy(false);
    });
    socket.connect();
    return () => {
      socket.off();
      socket.close();
    };
  }, []);
  return { state, online, busy, error, request };
}
