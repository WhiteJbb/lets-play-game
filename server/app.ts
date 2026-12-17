import { createServer } from "node:http";
import express from "express";
import { rooms } from "./rooms.ts";

export function createApp(grace?: number) {
  const app = express();
  app.disable("x-powered-by");
  app.get("/health", (_req, res) => res.json({ ok: true }));
  const server = createServer(app);
  const { stop } = rooms(server, grace);
  return { app, server, stop };
}
export function listen(server: ReturnType<typeof createApp>["server"]) {
  const port = Number(process.env.PORT || 3000);
  server.listen(port, process.env.HOST || "0.0.0.0", () =>
    console.log("한판 · http://localhost:" + port),
  );
}
