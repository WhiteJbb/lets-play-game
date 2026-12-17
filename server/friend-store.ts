import type { DatabaseSync } from "node:sqlite";
import type { FriendAction } from "../shared/friends.ts";

export const friendSchema = `
  CREATE TABLE friendships (
    sender INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    accepted INTEGER NOT NULL DEFAULT 0 CHECK(accepted IN (0, 1)),
    PRIMARY KEY(sender, recipient),
    CHECK(sender <> recipient)
  ) STRICT;
  CREATE UNIQUE INDEX friendship_pair ON friendships(min(sender, recipient), max(sender, recipient));
  CREATE INDEX friendships_recipient ON friendships(recipient);
`;

type Connection = {
  id: number;
  username: string;
  status: "friend" | "incoming" | "outgoing";
};

export function friendStore(db: DatabaseSync) {
  const lookup = db.prepare("SELECT id FROM users WHERE username = ?");
  const list = db.prepare(`
    SELECT u.id, u.username, CASE
      WHEN f.accepted THEN 'friend'
      WHEN f.recipient = :me THEN 'incoming'
      ELSE 'outgoing' END AS status
    FROM friendships f
    JOIN users u ON u.id = CASE WHEN f.sender = :me THEN f.recipient ELSE f.sender END
    WHERE f.sender = :me OR f.recipient = :me
    ORDER BY u.username
  `);
  const mutual = db.prepare(`
    SELECT 1 FROM friendships WHERE accepted = 1 AND
      ((sender = :me AND recipient = :other) OR (recipient = :me AND sender = :other))
  `);
  const pending = "WHERE sender = :other AND recipient = :me AND accepted = 0";
  // A single statement decides the transition, including its direction. Two
  // simultaneous requests never silently grant each other presence access.
  const changes = {
    add: db.prepare(`
      INSERT OR IGNORE INTO friendships(sender, recipient)
      SELECT :me, :other
      WHERE (SELECT count(*) FROM friendships WHERE sender = :me OR recipient = :me) < 200
        AND (SELECT count(*) FROM friendships WHERE sender = :other OR recipient = :other) < 200
        AND (SELECT count(*) FROM friendships WHERE sender = :me AND accepted = 0) < 40
        AND (SELECT count(*) FROM friendships WHERE recipient = :other AND accepted = 0) < 40
    `),
    accept: db.prepare("UPDATE friendships SET accepted = 1 " + pending),
    decline: db.prepare("DELETE FROM friendships " + pending),
    cancel: db.prepare(
      "DELETE FROM friendships WHERE recipient = :other AND sender = :me AND accepted = 0",
    ),
    remove: db.prepare(`
      DELETE FROM friendships WHERE accepted = 1 AND
        ((sender = :me AND recipient = :other) OR (recipient = :me AND sender = :other))
    `),
  };
  return {
    lookup: (username: string) =>
      lookup.get(username)?.id as number | undefined,
    list: (me: number) => list.all({ me }) as Connection[],
    mutual: (me: number, other: number) => !!mutual.get({ me, other }),
    change: (action: FriendAction, me: number, other: number) =>
      Object.hasOwn(changes, action) &&
      !!changes[action].run({ me, other }).changes,
  };
}
export type FriendStore = ReturnType<typeof friendStore>;
