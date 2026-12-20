import type { AdminStatus } from "../shared/admin-status.ts";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import type { Server as Http } from "node:http";
import { Server } from "socket.io";
import { catalog, gameId, playerCounts } from "../shared/games.ts";
import type {
  RankCanonical,
  RankFilter,
  RankMode,
  RankRoom,
} from "../shared/rank.ts";
import { rankEligibility, rankResult } from "./rank-adapters.ts";
import { seasonKst, validCanonical } from "./rank-rules.ts";
import type { Id, Request, Reply, Up, Down } from "../shared/games.ts";
import {
  cardNotAllowed,
  supportsCardHints,
  withoutCardHints,
} from "../shared/card-hints.ts";
import { friendService } from "./friends.ts";
import { Gomoku } from "./boards.ts";
import { ChessTable } from "./chess.ts";
import { isChessClock, type ChessClock } from "../shared/chess-control.ts";
import { start } from "./engine.ts";
import type { Game } from "./core.ts";
import type { Accounts } from "./accounts.ts";
import type { Database, MatchRecord, User } from "./database.ts";

interface Player {
  name: string;
  token: string;
  socket?: string;
  left?: number;
  // A departed finisher keeps their original index until the engine is discarded.
  departed?: boolean;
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
  chessClock?: ChessClock;
  gomokuClock?: ChessClock;
  cardHints: boolean;
  notice?: string;
  match?: {
    id: string;
    users: (number | undefined)[];
    saved: boolean;
    ledger: boolean;
    mode: RankMode;
    seasonId: string;
    voided?: string;
  };
  rankMode: RankMode;
  rankReady: Set<number>;
  rankEpoch: number;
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
    recordUnrankedCompatibility,
    contacts,
    rank,
    stageRank,
    finishRank,
    recoverRankResults,
    grace = 120000,
    invitationMs,
  }: {
    auth: Accounts;
    contacts: Database["friends"];
    record: Database["record"];
    recordUnrankedCompatibility: Database["recordUnrankedCompatibility"];
    rank: Database["rank"];
    stageRank: Database["stageRank"];
    finishRank: Database["finishRank"];
    recoverRankResults: Database["recoverRankResults"];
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
  const startedAt = Date.now();
  let tableNumber = 0;
  const observed = new WeakMap<Room, { label: string; createdAt: number; updatedAt: number }>();
  function observation(r: Room) {
    let meta = observed.get(r);
    if (!meta) {
      const now = Date.now();
      meta = { label: `테이블 ${++tableNumber}`, createdAt: now, updatedAt: now };
      observed.set(r, meta);
    }
    return meta;
  }
  function adminSnapshot(): AdminStatus {
    const socketRooms = new Map<string, string>();
    const socketNames = new Map<string, string>();
    const roomRows: AdminStatus["rooms"] = [...list.values()].map(r => {
      const meta = observation(r);
      const players = r.players.map(p => {
        const online = !!p.socket && io.sockets.sockets.has(p.socket);
        if (online && p.socket) { socketRooms.set(p.socket, meta.label); socketNames.set(p.socket, p.name); }
        return { name: p.name, kind: p.userId === undefined ? "guest" as const : "member" as const, online };
      });
      return { ...meta, game: r.game, phase: !r.board ? "waiting" : r.board.result ? "finished" : "playing",
        seats: r.players.length, connected: players.filter(p => p.online).length,
        reconnecting: r.players.filter(p => !p.departed && p.left !== undefined && !p.socket).length, players };
    });
    const members = new Map<number, AdminStatus["people"][number]>();
    const guests: AdminStatus["people"] = [];
    let memberConnections = 0;
    for (const socket of io.sockets.sockets.values()) {
      const user = auth.getUser(auth.sessionKey(socket.request));
      const room = socketRooms.get(socket.id);
      if (user) {
        memberConnections++;
        let entry = members.get(user.id);
        if (!entry) { entry = { label: auth.displayName(user), username: user.username, kind: "member", connections: 0, rooms: [] }; members.set(user.id, entry); }
        entry.connections++;
        if (room && !entry.rooms.includes(room)) entry.rooms.push(room);
      } else guests.push({ label: socketNames.get(socket.id) ?? "게스트 · 로비", kind: "guest", connections: 1, rooms: room ? [room] : [] });
    }
    return { checkedAt: Date.now(), startedAt, rooms: roomRows, people: [...members.values(), ...guests], totals: {
      connections: io.sockets.sockets.size, members: members.size, memberConnections, guestConnections: guests.length,
      rooms: roomRows.length, playing: roomRows.filter(r => r.phase === "playing").length,
      reconnectingSeats: roomRows.reduce((sum, r) => sum + r.reconnecting, 0), pendingResults: pending.size + voidPending.size,
    } };
  }
  type Pending = {
    record: MatchRecord;
    room: Room;
    official?: RankCanonical;
    mark?: "practice" | "untracked";
    staged?: boolean;
  };
  const pending = new Map<string, Pending>();
  const voidPending = new Map<string, string>();
  function voidRecord(id: string, reason: string) {
    try {
      rank.voidMatch(id, reason);
    } catch {
      voidPending.set(id, reason);
    }
  }
  function resetReady(r: Room, rev = r.rev + 1) {
    r.rankReady.clear();
    r.rankEpoch = rev;
  }
  const rankProblem = (r: Room) => {
    if (r.players.some((p) => p.userId === undefined))
      return "게스트와 함께하는 방은 일반전만 가능해요.";
    if (!playerCounts(r.game).includes(r.players.length))
      return "이 게임의 참가 인원을 먼저 채워 주세요.";
    return rankEligibility(r.game, r.players.length);
  };
  function rankScope(r: Room): RankFilter {
    return {
      game: r.game,
      division: r.game === "yut" && r.players.length === 4 ? "team" : "solo",
      seasonId:
        r.board && !r.board.result && r.match
          ? r.match.seasonId
          : seasonKst(Date.now()),
      mode: r.rankMode,
      page: 0,
    };
  }
  function viewRank(
    r: Room,
    viewer: number | undefined,
    publicBadges?: Map<number, ReturnType<Database["rank"]["seatBadge"]>>,
  ): RankRoom | undefined {
    try {
      const f = rankScope(r),
        problem = rankProblem(r);
      const matched = !!r.match?.ledger && viewer !== undefined;
      return {
        mode: r.rankMode,
        division: f.division,
        seasonId: f.seasonId,
        eligible: !problem,
        reason: r.match?.voided ?? problem,
        ready: r.players.map(
          (p) => p.userId !== undefined && r.rankReady.has(p.userId),
        ),
        seats: r.players.map((p) =>
          p.userId === undefined
            ? null
            : (() => {
                // During a game badges are public, independent of the recipient.
                // Cache only within this emission: never retain changed privacy,
                // rank results or lobby friend information across requests.
                const cached = publicBadges?.get(p.userId);
                if (cached) return cached;
                const badge = rank.seatBadge(p.userId, r.board ? undefined : viewer, f);
                publicBadges?.set(p.userId, badge);
                return badge;
              })(),
        ),
        matchId: matched ? r.match?.id : undefined,
        settling: !!(
          matched &&
          r.board?.result &&
          !r.match?.saved &&
          !r.match?.voided
        ),
      };
    } catch {
      return;
    }
  }
  const savePersonal = (r: Room, viewer: number | undefined) => {
    if (!r.match?.ledger || !r.match.saved || viewer === undefined) return;
    try {
      return rank.personal(r.match.id, viewer);
    } catch {
      return;
    }
  };
  const persist = (item: Pending) => {
    try {
      if (item.official) {
        if (!item.staged) {
          stageRank(item.record, item.official);
          item.staged = true;
        }
        finishRank(item.record.id);
      } else if (item.mark) recordUnrankedCompatibility(item.record, item.mark);
      else record(item.record);
      return true;
    } catch {
      return false;
    }
  };
  const finish = (r: Room) => {
    const board = r.board,
      scores = board?.outcomes,
      match = r.match;
    if (
      !board ||
      !scores ||
      !match ||
      match.saved ||
      match.voided ||
      pending.has(match.id)
    )
      return;
    resetReady(r, r.rev);
    const completed: MatchRecord = {
      id: match.id,
      game: r.game,
      endedAt: Date.now(),
      players: match.users.flatMap((userId, i) =>
        userId === undefined ? [] : [{ userId, outcome: scores[i] }],
      ),
    };
    if (!completed.players.length) return;
    let official = match.ledger ? rankResult(r.game, board) : undefined;
    if (
      official &&
      !validCanonical(official, board.n, r.game === "yut" && board.n === 4)
    )
      official = undefined;
    if (match.ledger && !official) {
      match.voided =
        "공식 순위를 확인할 수 없어 이 판의 랭크와 보상은 반영하지 않았어요.";
      voidRecord(match.id, match.voided);
      if (match.mode === "ranked") return;
    }
    const mark = match.ledger
      ? undefined
      : match.users.some((id) => id === undefined)
        ? "practice"
        : "untracked";
    const item: Pending = { record: completed, room: r, official, mark };
    match.saved = persist(item);
    if (!match.saved) {
      console.error("TABLE NO. 5: 전적 저장 실패, 재시도 예정");
      pending.set(match.id, item);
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
  function activeIdentity(p: Player) {
    try {
      if (
        p.socket &&
        p.userId !== undefined &&
        p.sessionKey &&
        auth.getUser(p.sessionKey)?.id === p.userId
      )
        return p.userId;
    } catch {
      // No account visibility from an unverifiable session.
    }
  }
  const canSeeAvatar = (viewer: number, owner: number) => {
    // Accepted friends can see profile photos even outside a shared room.
    // Pending requests never grant image access.
    if (contacts.mutual(viewer, owner)) return true;
    for (const room of list.values()) {
      const seats = room.players;
      if (
        seats.some(
          (p) => p.userId === viewer && activeIdentity(p) === viewer,
        ) &&
        seats.some((p) => p.userId === owner && activeIdentity(p) === owner)
      )
        return true;
    }
    return false;
  };
  const send = (r: Room, recipient?: string) => {
    if (!recipient) observation(r).updatedAt = Date.now();
    scheduleBoard(r);
    if (!recipient && (!r.board || r.boardVersion === r.rev)) friends.roomChanged(r);
    const item = r.match && pending.get(r.match.id);
    // If even the intake write failed, do not publish a winner or uncovered
    // cards. A durable but unsettled finish may show the game result, not RP.
    const confirming = !!item?.official && !item.staged;
    const identities = r.players.map(activeIdentity);
    const players = r.players.map((p, seat) => ({
      name: p.name,
      online: !!p.socket,
      ...(r.board && !r.board.result && r.board.seatFinished?.(seat) && { finished: true }),
      ...(p.departed && { departed: true }),
    }));
    const authenticatedPlayers = players.map((player, i) => {
      const id = identities[i];
      const avatar = id === undefined ? null : auth.avatarRef(id);
      return avatar ? { ...player, avatar } : player;
    });
    const publicBadges = r.board
      ? new Map<number, ReturnType<Database["rank"]["seatBadge"]>>()
      : undefined;
    r.players.forEach((p, me) => {
      if (recipient && p.socket !== recipient) return;
      const outcome = r.board?.outcomes?.[me];
      const rankViewer = identities[me];
      if (p.socket)
        io.sockets.sockets.get(p.socket)?.emit("state", {
          code: r.code,
          game: r.game,
          rev: r.rev,
          me,
          host: r.players.indexOf(r.host),
          players: rankViewer === undefined ? players : authenticatedPlayers,
          seatContacts:
            !r.board && rankViewer !== undefined
              ? friends.seatContacts(r, rankViewer)
              : undefined,
          seatedFriends:
            !r.board && p.userId !== undefined
              ? friends.seatedFriends(r, p.userId)
              : undefined,
          table: confirming
            ? undefined
            : withoutCardHints(r.game, r.board?.view(me), r.cardHints),
          confirmingResult: confirming || undefined,
          gomokuClock: r.game === "gomoku" ? r.gomokuClock ?? "unlimited" : undefined,
          chessClock: r.game === "chess" ? r.chessClock ?? "unlimited" : undefined,
          cardHints: supportsCardHints(r.game) ? r.cardHints : undefined,
          boardVersion: r.board ? r.boardVersion : undefined,
          notice: r.notice,
          rank: viewRank(r, rankViewer, publicBadges),
          rankResult: savePersonal(r, rankViewer),
          record:
            !confirming &&
            r.match?.ledger &&
            r.match?.users[me] !== undefined &&
            outcome &&
            !r.match?.voided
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
  const pruneDeparted = (r: Room) => {
    r.players = r.players.filter((p) => !p.departed);
  };
  const drop = (r: Room, p: Player) => {
    if (!list.has(r.code) || !r.players.includes(p)) return;
    const active = !!r.board && !r.board.result;
    if (active && r.board?.seatFinished?.(r.players.indexOf(p))) {
      // The engine, rank ledger and match users all refer to the opening seat
      // indices. Keep them stable, but revoke every route back into this seat.
      if (p.departed) return;
      p.departed = true;
      p.socket = undefined;
      p.left = undefined;
      p.sessionKey = undefined;
      p.token = "";
      transfer(r);
      r.notice = p.name + " 님이 먼저 나갔어요. 남은 참가자는 계속 플레이해요.";
      r.rev++;
      send(r);
      return;
    }
    const voided =
      active && r.match?.ledger
        ? "참가자가 돌아오지 않아 판을 종료했어요. 공식 기권 결과가 없어 점수와 보상은 반영하지 않았어요."
        : undefined;
    if (voided && r.match) voidRecord(r.match.id, voided);
    resetReady(r);
    r.players = r.players.filter((x) => x !== p && !x.departed);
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
      (voided ? " " + voided : active ? " 진행 중인 판이 종료됐어요." : "");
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
          rank.heartbeat(time);
          for (const [id, reason] of voidPending) {
            rank.voidMatch(id, reason);
            voidPending.delete(id);
          }
        } catch {
          console.error("TABLE NO. 5: 친구 목록 정리 실패");
        }
        for (const [id, item] of pending) {
          const wasStaged = item.staged;
          if (!persist(item)) {
            if (!wasStaged && item.staged && item.room.match?.id === id)
              send(item.room);
            // A blocked SQLite writer can already wait for its busy timeout.
            // Yield to live games; rotate a bad item instead of starving later ones.
            pending.delete(id);
            pending.set(id, item);
            break;
          }
          pending.delete(id);
          if (item.room.match?.id === id) {
            item.room.match.saved = true;
            send(item.room);
          }
        }
        try {
          if (recoverRankResults(new Set(pending.keys())))
            console.error(
              "TABLE NO. 5: 복구하지 못한 확정 전적이 남아 있어요.",
            );
        } catch {
          console.error("TABLE NO. 5: 확정 전적 복구 대기 중");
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
        // Keep relationship badges current for each participant without exposing
        // the friendship lists or changing the authoritative room revision.
        if (!error)
          for (const room of list.values())
            if (!room.board && room.players.some((p) => p.userId === user.id))
              send(room);
        return error ? fail(error) : {};
      }
      if (m.kind === "acceptInvite" && (!user || seat))
        return fail("로그인 후 로비에서 초대를 수락해 주세요.");
      if (!seat) {
        if (m.kind === "resume") {
          const r = list.get(m.code ?? ""),
            p = r?.players.find((p) => !p.departed && p.token === m.token);
          if (!r || !p)
            return fail("복귀할 자리가 없어요. 방에 다시 입장해 주세요.");
          if (p.userId !== undefined && p.userId !== user?.id)
            return {
              error:
                "이 자리에 입장했던 계정으로 다시 로그인하면 복귀할 수 있어요.",
              reauth: true,
            };
          if (p.left !== undefined && Date.now() - p.left >= grace)
            return fail("복귀 시간이 지났어요. 다음 판에 다시 참여해 주세요.");
          // During a fast reload, the old transport may not have closed yet.
          // Only this authenticated token path may hand an occupied seat over.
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
        const joiningRoom = m.kind === "join" ? list.get(m.code ?? "") : undefined;
        if (m.kind === "join" && !joiningRoom)
          return fail("방을 찾지 못했어요. 코드를 확인해 주세요.", "roomCode");
        if (joiningRoom) {
          const own = user && joiningRoom.players.find((player) => player.userId === user.id);
          if (own) {
            if (own.departed)
              return fail("이미 이 판에서 나왔어요. 다음 대기실에서 다시 참여해 주세요.", "roomCode");
            if (own.socket)
              return fail("다른 탭에서 이미 플레이 중이에요. 그 탭으로 돌아가 주세요.", "roomCode");
            if (own.left === undefined || Date.now() - own.left >= grace)
              return fail("복귀 시간이 지났어요. 다음 판에 다시 참여해 주세요.", "roomCode");
            // Account ID comes only from the verified session, never from the
            // nickname, code or caller. Synchronously consume this vacant seat.
            own.token = randomBytes(24).toString("hex");
            return { ...enter(joiningRoom, own), recoveredName: own.name };
          }
          if (joiningRoom.board)
            return fail("게임 중이에요. 대기실로 돌아오면 입장할 수 있어요.", "roomCode");
        }
        const name =
          user ? auth.displayName(user) : typeof m.name === "string" ? m.name.trim().normalize("NFC") : "";
        if (!user && (!name || [...name].length > 10 || /[\p{Cc}\p{Cf}\p{Cs}]/u.test(name)))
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
            rankMode: "normal" as const,
            rankReady: new Set<number>(),
            rankEpoch: 0,
          };
          list.set(code, r);
          return enter(r, p);
        }
        const invited = m.kind === "acceptInvite";
        const r =
          invited && user
            ? friends.invitedRoom(user, m.invitation)
            : joiningRoom;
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
          return fail(user ? "방에 같은 닉네임이 있어요. 프로필에서 닉네임을 변경해 주세요." : "이미 사용 중인 닉네임이에요.", "nickname");
        if (user && r.players.some((t) => t.userId === user.id))
          return fail(
            "이 계정으로 이미 입장했어요. 원래 탭에서 복귀해 주세요.",
          );
        if (r.players.length >= catalog[r.game].max)
          return fail("방이 꽉 찼어요.", roomIssue);
        r.players.push(p);
        resetReady(r);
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
        send(r, socket.id);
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
      const sameConsent =
        m.kind === "rankReady" &&
        Number.isSafeInteger(m.rev) &&
        m.rev! >= r.rankEpoch &&
        m.rev! <= r.rev;
      if (m.rev !== r.rev && !concurrent && !sameConsent) {
        send(r, socket.id);
        return fail("상황이 바뀌었어요. 다시 선택해 주세요.");
      }
      if (m.kind === "rankReady") {
        if (
          p.userId === undefined ||
          r.rankMode !== "ranked" ||
          (r.board && !r.board.result)
        )
          return fail("랭크 대기실에서만 동의할 수 있어요.");
        if (
          r.match?.ledger &&
          r.board?.result &&
          !r.match.saved &&
          !r.match.voided
        )
          return fail("이전 경기 기록을 확인하는 중이에요.");
        const problem = rankProblem(r);
        if (problem) return fail(problem);
        if (typeof m.ready !== "boolean")
          return fail("랭크 동의 상태를 확인해 주세요.");
        if (m.ready === r.rankReady.has(p.userId)) return {};
        if (m.ready) r.rankReady.add(p.userId);
        else r.rankReady.delete(p.userId);
      } else if (m.kind === "move") {
        const player = r.players.indexOf(p);
        const key = m.key;
        if (typeof key !== "string" || !r.board?.act(player, key)) {
          if (r.game === "oldmaid" && typeof key === "string" && key.startsWith("maidPair:"))
            return fail("같은 숫자나 글자의 카드 두 장을 골라 주세요. 조커는 짝이 없어요.");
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
          case "rankMode": {
            if (m.mode !== "normal" && m.mode !== "ranked")
              return fail("일반전 또는 랭크전을 선택해 주세요.");
            if (r.board && !r.board.result)
              return fail("판이 끝난 뒤 모드를 바꿀 수 있어요.");
            if (m.mode === r.rankMode) return {};
            if (m.mode === "ranked") {
              const problem = rankProblem(r);
              if (problem) return fail(problem);
            }
            r.rankMode = m.mode;
            resetReady(r);
            // Choosing rank explicitly is the host's consent for this lineup.
            if (m.mode === "ranked") r.rankReady.add(p.userId);
            break;
          }
          case "gomokuClock":
            if (r.game !== "gomoku" || r.board || !isChessClock(m.gomokuClock))
              return fail("오목 대기실에서 시간 설정을 선택해 주세요.");
            if (r.gomokuClock === m.gomokuClock) return {};
            r.gomokuClock = m.gomokuClock;
            resetReady(r);
            break;
          case "chessClock":
            if (r.game !== "chess" || r.board || !isChessClock(m.chessClock))
              return fail("체스 대기실에서 시간 설정을 선택해 주세요.");
            if (r.chessClock === m.chessClock) return {};
            r.chessClock = m.chessClock;
            resetReady(r);
            break;
          case "cardHints":
            if (!supportsCardHints(r.game) || typeof m.cardHints !== "boolean")
              return fail("이 게임의 카드 힌트 설정을 확인해 주세요.");
            if (m.cardHints === r.cardHints) return {};
            if (r.rankMode === "ranked" && r.board && !r.board.result)
              return fail("랭크전이 끝난 뒤 규칙을 바꿀 수 있어요.");
            r.cardHints = m.cardHints;
            resetReady(r);
            break;
          case "choose": {
            const game = gameId(m.game);
            if (r.board || !game || r.players.length > catalog[game].max)
              return fail("현재 인원으로 바꿀 수 없어요.");
            if (r.game === game) return {};
            r.game = game;
            resetReady(r);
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
            const mode = r.rankMode;
            if (
              r.match?.ledger &&
              r.board?.result &&
              !r.match.saved &&
              !r.match.voided
            )
              return fail("이전 경기 기록을 확인하는 중이에요.");
            if (mode === "ranked") {
              const problem = rankProblem(r);
              if (problem) return fail(problem);
              if (users.some((id) => id === undefined || !r.rankReady.has(id)))
                return fail("모든 참가자가 점수 반영에 동의해야 해요.");
            }
            const now = Date.now(),
              id = randomUUID(),
              board = start[r.game](r.players.map((p) => p.name));
            const enrolled = users.filter(
              (id): id is number => id !== undefined,
            );
            let ledger = false;
            if (enrolled.length === users.length) {
              try {
                const problem = rank.begin({
                  matchId: id,
                  game: r.game,
                  division:
                    r.game === "yut" && users.length === 4 ? "team" : "solo",
                  mode,
                  users: enrolled,
                  names: r.players.map((p) => p.name),
                  startedAt: now,
                  rules: { cardHints: r.cardHints },
                });
                if (problem && mode === "ranked") return fail(problem);
                ledger = !problem;
              } catch {
                if (mode === "ranked")
                  return fail(
                    "랭크 기록 서버에 연결할 수 없어요. 다시 시도하거나 일반전으로 바꿔 주세요.",
                  );
              }
            }
            if (board instanceof ChessTable) board.setClock(r.chessClock ?? "unlimited");
            if (board instanceof Gomoku) board.setClock(r.gomokuClock ?? "unlimited");
            r.board = board;
            r.boardVersion = r.rev + 1;
            r.match = {
              id,
              users,
              saved: false,
              ledger,
              mode,
              seasonId: seasonKst(now),
            };
            resetReady(r);
            break;
          }
          case "cancel":
            if (r.board && !r.board.result && r.match?.mode === "ranked")
              return fail(
                "진행 중인 랭크전은 방장이 임의로 무효 처리할 수 없어요.",
              );
            if (r.board && !r.board.result && r.match?.ledger)
              voidRecord(r.match.id, "정상 종료 전에 판이 중단됐어요.");
            r.board = undefined;
            r.match = undefined;
            pruneDeparted(r);
            transfer(r);
            resetReady(r);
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
  const unsubscribeAvatar = auth.onAvatar((id) => {
    try {
      friends.profileChanged(id);
    } catch {
      console.error("TABLE NO. 5: 친구 프로필 갱신 실패");
    }
    for (const room of list.values()) {
      if (
        !room.players.some((p) => p.userId === id && activeIdentity(p) === id)
      )
        continue;
      const ids = room.players.map(activeIdentity);
      const avatars = ids.map((id) =>
        id === undefined ? null : auth.avatarRef(id),
      );
      room.players.forEach((p, i) => {
        if (ids[i] !== undefined && p.socket)
          io.sockets.sockets
            .get(p.socket)
            ?.emit("seatAvatars", { code: room.code, rev: room.rev, avatars });
      });
    }
  });
  return {
    io,
    canSeeAvatar,
    adminSnapshot,
    stop: async () => {
      clearInterval(sweep);
      for (const r of boardTimers.keys()) stopTimer(r);
      unsubscribe();
      unsubscribeAvatar();
      await io.close();
      // Last opportunity to journal an in-memory finish. A confirmed journal
      // survives stop() even if its ledger writer remains unavailable.
      for (const item of pending.values()) persist(item);
      if ([...pending.values()].some((item) => item.official && !item.staged))
        throw Error("저장소에 기록할 수 없어 경기 결과를 확정하지 못했어요.");
      rank.stop();
    },
  };
}
