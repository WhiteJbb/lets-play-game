import { serveGamePages } from "./share-preview.ts";
import { serveBuildAssets } from "./static-assets.ts";
import { createApp, listen } from "./app.ts";
const { app, server, stop } = createApp();
app.use("/assets", serveBuildAssets("dist/assets"));
app.use(serveGamePages("dist"));
listen(server);

let stopping = false;
const shutdown = () => {
  if (stopping) return;
  stopping = true;
  void stop().catch(() => {
    console.error("TABLE NO. 5: 서버를 정상 종료하지 못했어요.");
    process.exitCode = 1;
  });
};
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
