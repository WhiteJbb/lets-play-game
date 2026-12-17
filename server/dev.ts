import { createServer } from "vite";
import { createApp, listen } from "./app.ts";
const { app, server } = createApp();
const vite = await createServer({
  server: { middlewareMode: true, hmr: { server } },
});
app.use(vite.middlewares);
listen(server);
