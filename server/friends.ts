import { randomUUID } from "node:crypto";
import type { Socket } from "socket.io";
import type {
  FriendCommand,
  FriendList,
  Invitation,
  SeatContact,
} from "../shared/friends.ts";
import { catalog, type Down, type Up } from "../shared/games.ts";
import type { Accounts } from "./accounts.ts";
import type { User } from "./database.ts";
import type { FriendStore } from "./friend-store.ts";
import { usernamePattern } from "./passwords.ts";
import type { Seat, Room } from "./rooms.ts";

type Tab = { socket: Socket<Up, Down>; key: string };
type Offer = {
  recipient: number;
  sender: number;
  room: Room;
  card: Invitation;
};

const invalid = "초대가 만료됐거나 더 이상 입장할 수 없어요.";
const slow = "잠시 후 다시 시도해 주세요.";
const requestFailed = "요청할 수 없어요. 아이디나 기존 요청을 확인해 주세요.";

// Scope all messages to authenticated tabs of a single account. No room
// broadcast contains the contact list, the inviter's account or an invite id.
export function friendService(
  auth: Accounts,
  store: FriendStore,
  invitationMs = 120_000,
) {
  const active = new Map<number, Map<string, Tab>>();
  const offers = new Map<string, Offer>();
  const limits = new Map<string, { count: number; until: number }>();

  function allow(key: string, max: number, ms: number) {
    const now = Date.now();
    let entry = limits.get(key);
    if (!entry || entry.until <= now) {
      if (!entry && limits.size >= 10000) return false;
      entry = { count: 0, until: now + ms };
      limits.set(key, entry);
    }
    return ++entry.count <= max;
  }
  function online(id: number) {
    const tabs = active.get(id);
    if (tabs)
      for (const { key } of tabs.values())
        if (auth.getUser(key)?.id === id) return true;
    return false;
  }
  function refresh(id: number) {
    const tabs = active.get(id);
    if (!tabs) return;
    const rows = store.list(id);
    const incoming: Invitation[] = [];
    const sent = new Set<number>();
    for (const offer of offers.values()) {
      if (offer.recipient === id) incoming.push(offer.card);
      if (offer.sender === id) sent.add(offer.recipient);
    }
    const list: FriendList = {
      username: "",
      friends: [],
      incoming: [],
      outgoing: [],
      invitations: incoming,
    };
    for (const row of rows) {
      if (row.status === "friend") {
        list.friends.push({
          username: row.username,
          online: online(row.id),
          invited: sent.has(row.id),
          avatar: auth.avatarRef(row.id),
        });
      } else list[row.status].push(row.username);
    }
    list.friends.sort((a, b) => Number(b.online) - Number(a.online));
    for (const { socket, key } of tabs.values()) {
      const current = auth.getUser(key);
      if (current?.id === id)
        socket.emit("friends", { ...list, username: current.username });
    }
  }
  function changedPresence(id: number) {
    for (const row of store.list(id))
      if (row.status === "friend") refresh(row.id);
  }

  function connect(socket: Tab["socket"], key: string | undefined) {
    const user = key && auth.getUser(key);
    if (!user || !key) return;
    const tabs = active.get(user.id) ?? new Map<string, Tab>();
    tabs.set(socket.id, { socket, key });
    active.set(user.id, tabs);
    socket.on("disconnect", () => {
      if (!tabs.delete(socket.id) || tabs.size) return;
      active.delete(user.id);
      try {
        changedPresence(user.id);
      } catch {
        console.error("TABLE NO. 5: 친구 접속 상태 갱신 실패");
      }
    });
    refresh(user.id);
    if (tabs.size === 1) changedPresence(user.id);
  }
  function forget(key?: string) {
    for (const [id, tabs] of active) {
      for (const [sid, tab] of tabs) {
        if (key ? tab.key !== key : auth.getUser(tab.key)?.id === id) continue;
        tabs.delete(sid);
        tab.socket.emit("friends", null);
      }
      if (!tabs.size) {
        active.delete(id);
        changedPresence(id);
      }
    }
  }

  function open(room: Room, sender: number, recipient: number) {
    const member = room.players.find((p) => p.userId === sender);
    return (
      !!member?.socket &&
      auth.getUser(member.sessionKey)?.id === sender &&
      !room.board &&
      room.players.length < catalog[room.game].max &&
      !room.players.some((p) => p.userId === recipient)
    );
  }
  function valid(offer: Offer) {
    const { card, room, sender, recipient } = offer;
    return (
      card.expiresAt > Date.now() &&
      room.game === card.game &&
      open(room, sender, recipient) &&
      store.mutual(sender, recipient)
    );
  }
  function removeIf(test: (o: Offer) => boolean) {
    const notify = new Set<number>();
    for (const [id, offer] of offers) {
      if (!test(offer)) continue;
      offers.delete(id);
      notify.add(offer.recipient);
      notify.add(offer.sender);
    }
    for (const id of notify) refresh(id);
  }
  function command(user: User, msg: FriendCommand | undefined, seat?: Seat) {
    const me = user.id;
    if (!msg || typeof msg.action !== "string") return "잘못된 요청이에요.";
    if (!allow("cmd:" + me, 40, 60_000)) return slow;
    if (msg.action === "roomAdd" || msg.action === "roomAccept") {
      if (
        !seat ||
        seat.p.userId !== me ||
        seat.r.board ||
        !Number.isInteger(msg.seat) ||
        msg.revision !== seat.r.rev
      )
        return "대기실 정보가 바뀌었어요. 다시 선택해 주세요.";
      const target = seat.r.players[msg.seat];
      const identity = target?.socket && auth.getUser(target.sessionKey);
      if (!identity || identity.id !== target.userId || identity.id === me)
        return "이 자리에는 친구 요청을 보낼 수 없어요.";
      // Resolve the account only inside the authenticated same-room boundary.
      msg = {
        action: msg.action === "roomAdd" ? "add" : "accept",
        username: identity.username,
      };
    }

    if (msg.action === "dismiss") {
      const offer = offers.get(msg.invitation);
      if (!offer || offer.recipient !== me) return invalid;
      removeIf((o) => o === offer);
      return;
    }
    if (!("username" in msg)) return "잘못된 요청이에요.";
    if (
      typeof msg.username !== "string" ||
      !usernamePattern.test(msg.username.trim())
    )
      return "아이디는 영문·숫자·밑줄 3~20자로 입력해 주세요.";
    if (msg.action === "add" && !allow("add:" + me, 10, 60_000)) return slow;
    const other = store.lookup(msg.username.trim().toLowerCase());
    if (!other || other === me) return requestFailed;
    if (msg.action === "invite") {
      if (!seat || seat.p.userId !== me || !store.mutual(me, other))
        return "대기실에서 친구만 초대할 수 있어요.";
      const room = seat.r;
      if (!open(room, me, other))
        return "이미 참여했거나 더 이상 초대할 수 없어요.";
      if (!online(other)) return "지금은 오프라인이에요.";
      if (
        [...offers.values()].some(
          (o) => o.sender === me && o.recipient === other,
        )
      )
        return "이미 초대를 보냈어요.";
      if (
        offers.size >= 2000 ||
        !allow("invite:" + me + ":" + other, 1, 15_000)
      )
        return slow;
      const card = {
        id: randomUUID(),
        from: user.username,
        game: room.game,
        expiresAt: Date.now() + invitationMs,
      };
      offers.set(card.id, { sender: me, recipient: other, room, card });
    } else {
      if (
        msg.action === "add" &&
        !allow("pair:" + me + ":" + other, 1, 300_000)
      )
        return slow;
      if (!store.change(msg.action, me, other))
        return msg.action === "add" ? requestFailed : "이미 처리한 요청이에요.";
      if (msg.action === "remove") {
        removeIf(
          (o) =>
            (o.sender === me && o.recipient === other) ||
            (o.sender === other && o.recipient === me),
        );
      }
    }
    refresh(me);
    refresh(other);
  }

  return {
    connect,
    profileChanged: changedPresence,
    command,
    forget,
    invalid,
    invitedRoom(user: User, invitation: string | undefined) {
      if (!invitation || typeof invitation !== "string") return;
      const offer = offers.get(invitation);
      if (offer?.recipient !== user.id) return;
      if (valid(offer)) return offer.room;
      removeIf((o) => o === offer);
    },
    seatContacts(room: Room, viewer: number): SeatContact[] | undefined {
      try {
        const relations = new Map(
          store.list(viewer).map((row) => [row.id, row.status]),
        );
        return room.players.map((p) =>
          p.userId === viewer
            ? "self"
            : p.userId === undefined
              ? "guest"
              : (relations.get(p.userId) ?? "none"),
        );
      } catch {
        return undefined;
      }
    },
    seatedFriends(room: Room, viewer: number) {
      const seats = new Set(room.players.map((player) => player.userId));
      if (![...seats].some((id) => id !== undefined && id !== viewer)) return;
      try {
        const present = store
          .list(viewer)
          .flatMap((friend) =>
            friend.status === "friend" && seats.has(friend.id)
              ? [friend.username]
              : [],
          );
        return present.length ? present : undefined;
      } catch {
        // A contact-list failure must never prevent a room snapshot.
        return undefined;
      }
    },
    // Called after membership/phase changes, including successful joins.
    // A failed nickname check does not consume an otherwise valid offer.
    roomChanged(room: Room) {
      try {
        removeIf((o) => o.room === room && !valid(o));
      } catch {
        // Social updates cannot interrupt a live game. The next sweep retries,
        // and acceptance always independently checks the current conditions.
        console.error("TABLE NO. 5: 초대 상태 갱신 실패");
      }
    },
    sweep() {
      forget();
      removeIf((o) => !valid(o));
      for (const [k, v] of limits) if (v.until <= Date.now()) limits.delete(k);
    },
  };
}
