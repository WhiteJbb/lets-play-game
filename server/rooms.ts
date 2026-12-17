import { randomBytes, randomInt, randomUUID } from "node:crypto";
import type { Server as Http } from "node:http";
import { Server } from "socket.io";
import { catalog, gameId, playerCounts } from "../shared/games.ts";
import type { Id, Request, Reply, Up, Down } from "../shared/games.ts";
import {
  cardNotAllowed,
  supportsCardHints,
  withoutCardHints,
} from "../shared/card-hints.ts";
import { friendService } from "./friends.ts";
import { start } from "./engine.ts";
import type { Game } from "./core.ts";
import type { Accounts } from "./accounts.ts";
import type { Database, MatchRecord, User } from "./database.ts";

interface Player {
  name: string;
  token: string;
  socket?: string;
  left?: number;
  userId?: number;
  sessionKey?: string;
}
export type Seat = { r: Room; p: Player };
export interface Room {
  code: string;
  game: Id;
  rev: number;
  host: Player;
  players: Player[];
  board?: Game;
  boardVersion?: number;
  cardHints: boolean;
  notice?: string;
  match?: { id: string; users: (number | undefined)[]; saved: boolean };
}
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const mint = () =>
  Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join(
    "",
  );
const fail = (error: string, entryIssue?: Reply["entryIssue"]): Reply =>
  entryIssue ? { error, entryIssue } : { error };

export function rooms(
  server: Http,
  {
    auth,
    record,
    contacts,
    grace = 120000,
    invitationMs,
  }: {
    auth: Accounts;
    contacts: Database["friends"];
    record: Database["record"];
    grace?: number;
    invitationMs?: number;
  },
) {
  const io = new Server<Up, Down>(server, {
    maxHttpBufferSize: 4096,
    perMessageDeflate: false,
    allowRequest: (req, cb) => {
      const origin = req.headers.origin;
      cb(null, !origin || origin === auth.origin(req));
    },
  });
  const friends = friendService(auth, contacts, invitationMs);
  const list = new Map<string, Room>();
  const pending = new Map<string, { record: MatchRecord; room: Room }>();
  const persist = (result: MatchRecord) => {
    try {
      record(result);
      return true;
    } catch {
      return false;
    }
  };
  const finish = (r: Room) => {
    const scores = r.board?.outcomes,
      match = r.match;
    if (!scores || !match || match.saved || pending.has(match.id)) return;
    const completed: MatchRecord = {
      id: match.id,
      game: r.game,
      endedAt: Date.now(),
      players: match.users.flatMap((userId, i) =>
        userId === undefined ? [] : [{ userId, outcome: scores[i] }],
      ),
    };
    if (!completed.players.length) return;
    match.saved = persist(completed);
    if (!match.saved) {
      console.error("TABLE NO. 5: 전적 저장 실패, 재시도 예정");
      pending.set(match.id, { record: completed, room: r });
    }
  };
  const boardTimers = new Map<
    Room,
    { timer: ReturnType<typeof setTimeout>; board: Game; at: number }
  >();
  const stopTimer = (r: Room) => {
    const previous = boardTimers.get(r);
    if (previous) clearTimeout(previous.timer);
    boardTimers.delete(r);
  };
  const expireBoard = (r: Room, now: number) => {
    if (!r.board?.expire?.(now)) return;
    r.rev++;
    finish(r);
    send(r);
  };
  const scheduleBoard = (r: Room) => {
    const board = r.board,
      at = board?.timeoutAt?.(),
      previous = boardTimers.get(r);
    if (previous && previous.board === board && previous.at === at) return;
    stopTimer(r);
    if (!board || at === undefined || list.get(r.code) !== r) return;
    const timer = setTimeout(
      () => {
        boardTimers.delete(r);
        if (list.get(r.code) !== r || r.board !== board) return;
        expireBoard(r, Date.now());
        scheduleBoard(r);
      },
      Math.max(0, at - Date.now()),
    ).unref();
    boardTimers.set(r, { timer, board, at });
  };
  const send = (r: Room) => {
    scheduleBoard(r);
    if (!r.board || r.boardVersion === r.rev) friends.roomChanged(r);
    const players = r.players.map((p) => ({
      name: p.name,
      online: !!p.socket,
    }));
    r.players.forEach((p, me) => {
      const outcome = r.board?.outcomes?.[me];
      if (p.socket)
        io.sockets.sockets.get(p.socket)?.emit("state", {
          code: r.code,
          game: r.game,
          rev: r.rev,
          me,
          host: r.players.indexOf(r.host),
          players,
          seatedFriends:
            !r.board && p.userId !== undefined
              ? friends.seatedFriends(r, p.userId)
              : undefined,
          table: withoutCardHints(r.game, r.board?.view(me), r.cardHints),
          cardHints: supportsCardHints(r.game) ? r.cardHints : undefined,
          boardVersion: r.board ? r.boardVersion : undefined,
          notice: r.notice,
          record:
            r.match?.users[me] !== undefined && outcome
              ? { outcome, saved: r.match.saved }
              : undefined,
        });
    });
  };
  const transfer = (r: Room) => {
    if (r.host.socket && r.players.includes(r.host)) return;
    const account =
      r.players.find((p) => p.userId !== undefined && p.socket) ??
      (r.players.includes(r.host)
        ? r.host
        : r.players.find((p) => p.userId !== undefined));
    if (account) r.host = account;
  };
  const drop = (r: Room, p: Player) => {
    if (!list.has(r.code) || !r.players.includes(p)) return;
    r.players = r.players.filter((x) => x !== p);
    if (!r.players.some((p) => p.userId !== undefined)) {
      list.delete(r.code);
      stopTimer(r);
      for (const guest of r.players) {
        if (guest.socket)
          io.sockets.sockets
            .get(guest.socket)
            ?.emit("gone", "방을 운영할 계정이 남지 않아 방이 닫혔어요.");
        guest.socket = undefined;
      }
      r.players = [];
      friends.roomChanged(r);
      return;
    }
    r.notice =
      p.name +
      " 님이 나갔어요." +
      (r.board && !r.board.result ? " 진행 중인 판이 종료됐어요." : "");
    r.board = undefined;
    r.match = undefined;
    transfer(r);
    r.rev++;
    send(r);
  };
  const revoke = (r: Room, p: Player) => {
    if (!p.socket) return;
    io.sockets.sockets
      .get(p.socket)
      ?.emit("reauth", "로그인이 만료되었어요. 다시 로그인하고 복귀해 주세요.");
    p.socket = undefined;
    p.left = Date.now();
    transfer(r);
    send(r);
  };
  const unsubscribe = auth.onRevoke((key) => {
    try {
      friends.forget(key);
    } catch {
      console.error("TABLE NO. 5: 접속 상태 정리 실패");
    }
    for (const r of list.values())
      for (const p of r.players) if (key === p.sessionKey) revoke(r, p);
  });
  let retryAt = 0;
  const sweep = setInterval(
    () => {
      const time = Date.now();
      for (const r of list.values())
        for (const p of r.players) {
          if (p.socket && p.sessionKey) {
            try {
              if (!auth.getUser(p.sessionKey)) revoke(r, p);
            } catch {
              // Leave seats in place if the session store is temporarily unavailable.
            }
          }
          if (!p.socket && p.left !== undefined && time - p.left >= grace)
            drop(r, p);
        }
      if (time >= retryAt) {
        retryAt = time + 5000;
        try {
          friends.sweep();
        } catch {
          console.error("TABLE NO. 5: 친구 목록 정리 실패");
        }
        for (const [id, item] of pending) {
          if (!persist(item.record)) break;
          pending.delete(id);
          if (item.room.match?.id === id) {
            item.room.match.saved = true;
            send(item.room);
          }
        }
      }
    },
    Math.min(5000, grace),
  ).unref();
  io.on("connection", (socket) => {
    let seat: Seat | undefined;
    const key = auth.sessionKey(socket.request);
    try {
      friends.connect(socket, key);
    } catch {
      console.error("TABLE NO. 5: 친구 목록을 불러오지 못했어요.");
    }
    const enter = (r: Room, p: Player) => {
      if (p.socket && p.socket !== socket.id) {
        const old = io.sockets.sockets.get(p.socket);
        old?.emit("gone", "다른 탭에서 같은 자리로 돌아왔어요.");
      }
      seat = { r, p };
      p.socket = socket.id;
      p.sessionKey = p.userId === undefined ? undefined : key;
      p.left = undefined;
      transfer(r);
      send(r);
      return { code: r.code, token: p.token };
    };
    const handle = (m: Request): Reply => {
      if (!m || typeof m.kind !== "string")
        return fail("요청을 확인해 주세요.");
      if (seat && seat.p.socket !== socket.id) seat = undefined;
      let user: User | undefined;
      if (!seat || seat.p.userId !== undefined) user = auth.getUser(key);
      if (seat?.p.userId !== undefined && seat.p.userId !== user?.id) {
        revoke(seat.r, seat.p);
        seat = undefined;
        return fail("다시 로그인해 주세요.");
      }
      if (m.kind === "friends") {
        if (!user) return fail("로그인 후 이용해 주세요.");
        const error = friends.command(user, m.friend, seat);
        return error ? fail(error) : {};
      }
      if (m.kind === "acceptInvite" && (!user || seat))
        return fail("로그인 후 로비에서 초대를 수락해 주세요.");
      if (!seat) {
        if (m.kind === "resume") {
          const r = list.get(m.code ?? ""),
            p = r?.players.find((p) => p.token === m.token);
          if (!r || !p)
            return fail("복귀할 자리가 없어요. 방에 다시 입장해 주세요.");
          if (p.userId !== undefined && p.userId !== user?.id)
            return {
              error:
                "이 자리에 입장했던 계정으로 다시 로그인하면 복귀할 수 있어요.",
              reauth: true,
            };
          return enter(r, p);
        }
        if (
          m.kind !== "create" &&
          m.kind !== "join" &&
          m.kind !== "acceptInvite"
        )
          return fail("먼저 입장해 주세요.");
        if (m.kind === "create" && !user)
          return fail("로그인한 계정만 방을 만들 수 있어요.");
        const name =
          typeof m.name === "string" ? m.name.trim().normalize("NFC") : "";
        if (!name || [...name].length > 10 || /[\p{Cc}\p{Cf}]/u.test(name))
          return fail("닉네임은 1~10자로 입력해 주세요.", "nickname");
        const p: Player = {
          name,
          token: randomBytes(24).toString("hex"),
          userId: user?.id,
        };
        if (m.kind === "create") {
          const game = gameId(m.game);
          if (!game) return fail("게임을 선택해 주세요.");
          if (list.size >= 500) return fail("잠시 후 방을 만들어 주세요.");
          let code = mint();
          while (list.has(code)) code = mint();
          const r = {
            code,
            game,
            host: p,
            players: [p],
            rev: 0,
            cardHints: true,
          };
          list.set(code, r);
          return enter(r, p);
        }
        const invited = m.kind === "acceptInvite";
        const r =
          invited && user
            ? friends.invitedRoom(user, m.invitation)
            : list.get(m.code ?? "");
        if (!r || list.get(r.code) !== r)
          return invited
            ? fail(friends.invalid)
            : fail("방을 찾지 못했어요. 코드를 확인해 주세요.", "roomCode");
        const roomIssue = invited ? undefined : "roomCode";
        if (r.board)
          return fail(
            "게임 중이에요. 대기실로 돌아오면 입장할 수 있어요.",
            roomIssue,
          );
        if (r.players.some((t) => t.name === name))
          return fail("이미 사용 중인 닉네임이에요.", "nickname");
        if (user && r.players.some((t) => t.userId === user.id))
          return fail(
            "이 계정으로 이미 입장했어요. 원래 탭에서 복귀해 주세요.",
          );
        if (r.players.length >= catalog[r.game].max)
          return fail("방이 꽉 찼어요.", roomIssue);
        r.players.push(p);
        r.rev++;
        r.notice = undefined;
        return enter(r, p);
      }
      const { r, p } = seat;
      if (m.kind === "leave") {
        seat = undefined;
        p.socket = undefined;
        drop(r, p);
        return {};
      }
      if (m.kind === "sync") {
        send(r);
        return {};
      }
      expireBoard(r, Date.now());
      const concurrent =
        m.kind === "move" &&
        typeof m.key === "string" &&
        typeof m.rev === "number" &&
        Number.isInteger(m.rev) &&
        m.rev <= r.rev &&
        r.board?.acceptsConcurrent?.(r.players.indexOf(p), m.key);
      if (m.rev !== r.rev && !concurrent) {
        send(r);
        return fail("상황이 바뀌었어요. 다시 선택해 주세요.");
      }
      if (m.kind === "move") {
        const player = r.players.indexOf(p);
        const key = m.key;
        if (typeof key !== "string" || !r.board?.act(player, key)) {
          if (
            typeof key === "string" &&
            key.startsWith("card:") &&
            !r.cardHints &&
            supportsCardHints(r.game) &&
            r.board?.turn === player &&
            !r.board.result
          )
            return fail(cardNotAllowed);
          return fail("지금은 할 수 없는 행동이에요.");
        }
      } else {
        if (r.host !== p || p.userId === undefined)
          return fail("방장만 할 수 있어요.");
        switch (m.kind) {
          case "cardHints":
            if (!supportsCardHints(r.game) || typeof m.cardHints !== "boolean")
              return fail("이 게임의 카드 힌트 설정을 확인해 주세요.");
            if (m.cardHints === r.cardHints) return {};
            r.cardHints = m.cardHints;
            break;
          case "choose": {
            const game = gameId(m.game);
            if (r.board || !game || r.players.length > catalog[game].max)
              return fail("현재 인원으로 바꿀 수 없어요.");
            r.game = game;
            break;
          }
          case "start": {
            if (r.board && !r.board.result) return fail("이미 게임 중이에요.");
            if (
              !playerCounts(r.game).includes(r.players.length) ||
              r.players.some((p) => !p.socket)
            )
              return fail("친구가 더 필요하거나 연결을 기다리는 중이에요.");
            const users = r.players.map((p) => p.userId);
            if (users.some((id) => id !== undefined) && pending.size >= 100)
              return fail(
                "전적 저장을 기다리고 있어요. 잠시 후 다시 시도해 주세요.",
              );
            if (
              r.players.some((p) => p.sessionKey && !auth.getUser(p.sessionKey))
            )
              return fail(
                "로그인이 만료된 친구가 있어요. 다시 접속하면 시작해 주세요.",
              );
            r.board = start[r.game](r.players.map((p) => p.name));
            r.boardVersion = r.rev + 1;
            r.match = { id: randomUUID(), users, saved: false };
            break;
          }
          case "cancel":
            r.board = undefined;
            r.match = undefined;
            break;
          case "remove": {
            const missing =
              typeof m.seat === "number" && Number.isInteger(m.seat)
                ? r.players[m.seat]
                : null;
            if (!missing || missing.socket || r.board)
              return fail("대기실에서 비어 있는 자리만 비울 수 있어요.");
            drop(r, missing);
            return {};
          }
          default:
            return fail("알 수 없는 요청이에요.");
        }
      }
      r.notice = undefined;
      r.rev++;
      finish(r);
      send(r);
      return {};
    };
    let budget = 40,
      time = Date.now();
    socket.on("request", (m, ack) => {
      if (typeof ack !== "function") return;
      const now = Date.now();
      budget = Math.min(40, budget + (now - time) / 80);
      time = now;
      if (budget < 1) {
        ack(fail("너무 빨라요. 잠시 후 다시 시도해 주세요."));
        return;
      }
      budget--;
      let reply: Reply;
      try {
        reply = handle(m);
      } catch {
        console.error("TABLE NO. 5: 방 요청 처리 실패");
        reply = fail("서버에 문제가 생겼어요. 잠시 후 다시 시도해 주세요.");
      }
      ack(reply);
    });
    socket.on("disconnect", () => {
      if (!seat || seat.p.socket !== socket.id) return;
      const { p, r } = seat;
      p.socket = undefined;
      p.left = Date.now();
      transfer(r);
      send(r);
    });
  });
  return {
    io,
    stop: async () => {
      clearInterval(sweep);
      for (const r of boardTimers.keys()) stopTimer(r);
      unsubscribe();
      await io.close();
    },
  };
}
