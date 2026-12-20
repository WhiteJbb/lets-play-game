import { adminStatusApi } from "./admin-status.ts";
import { createServer } from "node:http";
import express from "express";
import { accounts } from "./accounts.ts";
import { openDatabase } from "./database.ts";
import { rooms } from "./rooms.ts";

export function createApp(
  options: {
    grace?: number;
    invitationMs?: number;
    dbPath?: string;
    trustProxy?: string;
    allowInsecure?: boolean;
    signupInviteCode?: string;
  } = {},
) {
  const app = express();
  app.disable("x-powered-by");
  const trustProxy = options.trustProxy ?? process.env.TRUST_PROXY;
  if (trustProxy) app.set("trust proxy", trustProxy);
  app.get("/health", (_req, res) => res.json({ ok: true }));
  const server = createServer(app);
  const db = openDatabase(
    options.dbPath ?? process.env.DB_PATH ?? "./data/hanpan.sqlite",
  );
  if (db.recoverRankResults())
    console.error("TABLE NO. 5: 일부 확정 전적의 정산을 재시도합니다.");
  let avatarAccess: (viewer: number, owner: number) => boolean = () => false;
  adminStatusApi(app, () => auth, () => adminSnapshot());
  const auth = accounts(
    app,
    db,
    options.allowInsecure ?? process.env.ALLOW_INSECURE_LAN_LOGIN === "1",
    options.signupInviteCode ?? process.env.SIGNUP_INVITE_CODE,
    (viewer, owner) => avatarAccess(viewer, owner),
  );
  const { stop, canSeeAvatar, adminSnapshot } = rooms(server, {
    grace: options.grace,
    invitationMs: options.invitationMs,
    auth,
    record: db.record,
    recordUnrankedCompatibility: db.recordUnrankedCompatibility,
    contacts: db.friends,
    rank: db.rank,
    stageRank: db.stageRank,
    finishRank: db.finishRank,
    recoverRankResults: db.recoverRankResults,
  });
  avatarAccess = canSeeAvatar;
  const maintenance = setInterval(() => {
    try {
      auth.sweep();
    } catch {
      console.error("TABLE NO. 5: 세션 정리 실패");
    }
  }, 60_000).unref();
  return {
    app,
    server,
    stop: async () => {
      clearInterval(maintenance);
      try {
        await stop();
      } finally {
        db.close();
      }
    },
  };
}
export function listen(server: ReturnType<typeof createApp>["server"]) {
  const port = Number(process.env.PORT || 3000);
  server.listen(port, process.env.HOST || "0.0.0.0", () =>
    console.log("TABLE NO. 5 · http://localhost:" + port),
  );
}
