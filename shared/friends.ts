import type { Id } from "./games.ts";

export type FriendAction = "add" | "accept" | "decline" | "cancel" | "remove";
export type FriendCommand =
  | { action: FriendAction | "invite"; username: string }
  | { action: "roomAdd" | "roomAccept"; seat: number; revision: number }
  | { action: "dismiss"; invitation: string };
export type Friend = {
  username: string;
  online: boolean;
  invited: boolean;
  avatar?: string | null;
};
export type Invitation = {
  id: string;
  from: string;
  game: Id;
  expiresAt: number;
};
export type FriendList = {
  username: string;
  friends: Friend[];
  incoming: string[];
  outgoing: string[];
  invitations: Invitation[];
};

export type SeatContact =
  "self" | "guest" | "friend" | "incoming" | "outgoing" | "none";
