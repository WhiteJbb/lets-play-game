import { randomBytes, randomInt } from "node:crypto";
import type { Server as Http } from "node:http";
import { Server } from "socket.io";
import { catalog, ids } from "../shared/games.ts";
import type { Id, Request, Reply, Up, Down } from "../shared/games.ts";
import { start } from "./engine.ts";
import type { Game } from "./core.ts";

interface Player {
  name: string;
  token: string;
  socket?: string;
  left?: number;
}
interface Room {
  code: string;
  game: Id;
  rev: number;
  host: Player;
  players: Player[];
  board?: Game;
  notice?: string;
}
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const mint = () =>
  Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join(
    "",
  );
const fail = (error: string) => ({ error });

export function rooms(server: Http, grace = 120000) {
  const io = new Server<Up, Down>(server, {
    maxHttpBufferSize: 4096,
    perMessageDeflate: false,
    allowRequest: (req, cb) => {
      const origin = req.headers.origin;
      try {
        cb(null, !origin || new URL(origin).host === req.headers.host);
      } catch {
        cb(null, false);
      }
    },
  });
  const list = new Map<string, Room>();
  const send = (r: Room) => {
    const players = r.players.map((p) => ({
      name: p.name,
      online: !!p.socket,
    }));
    r.players.forEach((p, me) => {
      if (p.socket)
        io.sockets.sockets.get(p.socket)?.emit("state", {
          code: r.code,
          game: r.game,
          rev: r.rev,
          me,
          host: r.players.indexOf(r.host),
          players,
          table: r.board?.view(me),
          notice: r.notice,
        });
    });
  };
  const transfer = (r: Room) => {
    if (!r.host.socket || !r.players.includes(r.host))
      r.host = r.players.find((p) => p.socket) ?? r.players[0];
  };
  const drop = (r: Room, p: Player) => {
    r.players = r.players.filter((x) => x !== p);
    if (!r.players.length) {
      list.delete(r.code);
      return;
    }
    r.notice =
      p.name +
      " 님이 나갔어요." +
      (r.board && !r.board.result ? " 진행 중인 판이 종료됐어요." : "");
    r.board = undefined;
    transfer(r);
    r.rev++;
    send(r);
  };
  const sweep = setInterval(
    () => {
      for (const r of list.values())
        for (const p of r.players) {
          if (!p.socket && p.left !== undefined && Date.now() - p.left >= grace)
            drop(r, p);
        }
    },
    Math.min(5000, grace),
  ).unref();
  io.on("connection", (socket) => {
    let seat: { r: Room; p: Player } | undefined;
    const enter = (r: Room, p: Player) => {
      if (p.socket && p.socket !== socket.id) {
        const old = io.sockets.sockets.get(p.socket);
        old?.emit("gone", "다른 탭에서 같은 자리로 돌아왔어요.");
      }
      seat = { r, p };
      p.socket = socket.id;
      p.left = undefined;
      transfer(r);
      send(r);
      return { code: r.code, token: p.token };
    };
    const handle = (m: Request): Reply => {
      if (!m || typeof m.kind !== "string")
        return fail("요청을 확인해 주세요.");
      if (seat && seat.p.socket !== socket.id) seat = undefined;
      if (!seat) {
        if (m.kind === "resume") {
          const r = list.get(m.code ?? ""),
            p = r?.players.find((p) => p.token === m.token);
          return r && p
            ? enter(r, p)
            : fail("복귀할 자리가 없어요. 방에 다시 입장해 주세요.");
        }
        if (m.kind !== "create" && m.kind !== "join")
          return fail("먼저 입장해 주세요.");
        const name =
          typeof m.name === "string" ? m.name.trim().normalize("NFC") : "";
        if (!name || [...name].length > 10 || /[\p{Cc}\p{Cf}]/u.test(name))
          return fail("닉네임은 1~10자로 입력해 주세요.");
        const p: Player = { name, token: randomBytes(24).toString("hex") };
        if (m.kind === "create") {
          if (!m.game || !ids.includes(m.game))
            return fail("게임을 선택해 주세요.");
          if (list.size >= 500) return fail("잠시 후 방을 만들어 주세요.");
          let code = mint();
          while (list.has(code)) code = mint();
          const r = { code, game: m.game, host: p, players: [p], rev: 0 };
          list.set(code, r);
          return enter(r, p);
        }
        const r = list.get(m.code ?? "");
        if (!r) return fail("방을 찾지 못했어요. 코드를 확인해 주세요.");
        if (r.board)
          return fail("게임 중이에요. 대기실로 돌아오면 입장할 수 있어요.");
        if (r.players.some((t) => t.name === name))
          return fail("이미 사용 중인 닉네임이에요.");
        if (r.players.length >= catalog[r.game].max)
          return fail("방이 꽉 찼어요.");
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
      if (m.rev !== r.rev) {
        send(r);
        return fail("상황이 바뀌었어요. 다시 선택해 주세요.");
      }
      if (m.kind === "move") {
        if (
          typeof m.key !== "string" ||
          !r.board?.act(r.players.indexOf(p), m.key)
        )
          return fail("지금은 할 수 없는 행동이에요.");
      } else {
        if (r.host !== p) return fail("방장만 할 수 있어요.");
        switch (m.kind) {
          case "choose":
            if (
              r.board ||
              !m.game ||
              !ids.includes(m.game) ||
              r.players.length > catalog[m.game].max
            )
              return fail("현재 인원으로 바꿀 수 없어요.");
            r.game = m.game;
            break;
          case "start": {
            if (r.board && !r.board.result) return fail("이미 게임 중이에요.");
            if (
              r.players.length < catalog[r.game].min ||
              r.players.some((p) => !p.socket)
            )
              return fail("친구가 더 필요하거나 연결을 기다리는 중이에요.");
            r.board = start[r.game](r.players.map((p) => p.name));
            break;
          }
          case "cancel":
            r.board = undefined;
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
      ack(handle(m));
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
      await io.close();
    },
  };
}
