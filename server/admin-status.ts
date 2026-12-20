import type { Express } from "express";
import type { Accounts } from "./accounts.ts";
import type { AdminStatus } from "../shared/admin-status.ts";

export function adminStatusApi(
  app: Express,
  getAuth: () => Accounts,
  snapshot: () => AdminStatus,
) {
  // This endpoint is deliberately read-only. It never serializes Room or Socket objects.
  app.get("/api/admin/status", (req, res) => {
    res.set({
      "Cache-Control": "no-store",
      Vary: "Cookie",
      "X-Content-Type-Options": "nosniff",
    });
    const auth = getAuth();
    if (
      req.headers["sec-fetch-site"] === "cross-site" ||
      (req.headers.origin && req.headers.origin !== auth.origin(req))
    ) {
      res.status(403).json({ error: "이 사이트에서 다시 열어 주세요." });
      return;
    }
    try {
      const user = auth.getUser(auth.sessionKey(req));
      if (!user) {
        res.status(401).json({ error: "관리자 계정으로 로그인해 주세요." });
        return;
      }
      if (user.role !== "admin") {
        res.status(403).json({ error: "관리자만 볼 수 있어요." });
        return;
      }
      res.json(snapshot());
    } catch {
      res
        .status(503)
        .json({
          error: "현황을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.",
        });
    }
  });
}
