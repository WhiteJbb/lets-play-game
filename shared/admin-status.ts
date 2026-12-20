import type { Id } from "./games.ts";
export type AdminStatus = {
  checkedAt: number;
  startedAt: number;
  totals: {
    connections: number;
    members: number;
    memberConnections: number;
    guestConnections: number;
    rooms: number;
    playing: number;
    reconnectingSeats: number;
    pendingResults: number;
  };
  rooms: {
    label: string;
    game: Id;
    phase: "waiting" | "playing" | "finished";
    seats: number;
    connected: number;
    reconnecting: number;
    createdAt: number;
    updatedAt: number;
    players: { name: string; kind: "member" | "guest"; online: boolean }[];
  }[];
  people: {
    label: string;
    username?: string;
    kind: "member" | "guest";
    connections: number;
    rooms: string[];
  }[];
};
