import express from "express";
import { createApp, listen } from "./app.ts";
const { app, server, stop } = createApp();
app.use(express.static("dist"));
listen(server);

let stopping = false;
const shutdown = () => {
  if (stopping) return;
  stopping = true;
  void stop().catch(() => {
    console.error("한판: 서버를 정상 종료하지 못했어요.");
    process.exitCode = 1;
  });
};
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
