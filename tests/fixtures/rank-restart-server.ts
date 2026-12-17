// Only run by rank-durability.test with its throwaway database, never a default DB.
import { basename } from "node:path";
import { createApp } from "../../server/app.ts";
import { Blackjack } from "../../server/cards.ts";
import { start } from "../../server/engine.ts";
const path = process.argv[2];
if (!process.send || !path || basename(path) !== "rank-restart-test.sqlite")
  throw Error("temp test process only");
start.blackjack = (names) => new Blackjack(names, [7, 8, 8, 9]); // host 17, peer 19
const { server, stop } = createApp({ dbPath: path });
server.listen(0, "127.0.0.1", () => {
  const a = server.address();
  if (a && typeof a === "object") process.send!({ port: a.port });
});
process.once("SIGTERM", () => {
  void stop()
    .catch(() => {
      process.exitCode = 1;
    })
    .finally(() => process.disconnect());
});
