import test from "node:test";
import { strict as assert } from "node:assert";
import { roomEntryCode } from "../web/room-entry.ts";

const lobby = { origin: "https://table.example.test", pathname: "/" };

test("room entry parses codes and only its own invitation page", () => {
  for (const text of [
    "ABCD23",
    "abcd23",
    "  ABC D23 ",
    "?room=abcd23",
    "/?room=ABCD23",
    "https://table.example.test/?room=ABCD23",
  ])
    assert.equal(roomEntryCode(text, lobby), "ABCD23", text);
  for (const text of [
    "",
    "ABC012",
    "https://example.test/?room=ABCD23",
    "https://table.example.test.evil.test/?room=ABCD23",
    "https://other@table.example.test/?room=ABCD23",
    "https://table.example.test/debug?room=ABCD23",
    "https://table.example.test/?room=ABCD23&room=ZZZZZZ",
    "https://table.example.test/#room=ABCD23",
    "javascript:document.location",
  ])
    assert.equal(roomEntryCode(text, lobby), undefined, text);
});
