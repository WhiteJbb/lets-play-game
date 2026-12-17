import express from "express";
import type { Request, Response, RequestHandler } from "express";
import type { IncomingMessage } from "node:http";
import { gameId } from "../shared/games.ts";
import type { RankFilter, RankPreferences } from "../shared/rank.ts";
import type { Database } from "./database.ts";
import { seasonKst } from "./rank-rules.ts";
import { usernamePattern } from "./passwords.ts";

export function rankEndpoints(
  db: Database,
  sessionKey: (req: IncomingMessage) => string | undefined,
  sameOrigin: RequestHandler,
) {
  const router = express.Router();
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  function filter(req: Request, id: number): RankFilter | undefined {
    const { game, division, seasonId, mode, seats, page } = req.query;
    const gameKey =
      game === undefined ? (db.rank.lastGame(id) ?? "one") : gameId(game);
    if (
      !gameKey ||
      (division !== undefined && division !== "solo" && division !== "team") ||
      (seasonId !== undefined &&
        (typeof seasonId !== "string" || !/^20\d{2}-Q[1-4]$/.test(seasonId))) ||
      (mode !== undefined &&
        mode !== "normal" &&
        mode !== "ranked" &&
        mode !== "all") ||
      (seats !== undefined &&
        (typeof seats !== "string" || !/^[2-6]$/.test(seats))) ||
      (page !== undefined &&
        (typeof page !== "string" || !/^\d{1,3}$/.test(page)))
    )
      return;
    if (division === "team" && gameKey !== "yut") return;
    return {
      game: gameKey,
      division: division ?? "solo",
      seasonId: seasonId ?? seasonKst(Date.now()),
      mode: mode ?? "all",
      seats: seats === undefined ? undefined : Number(seats),
      page: page === undefined ? 0 : Number(page),
    };
  }
  const absent = (res: Response) =>
    res.status(404).json({ error: "공개된 기록을 찾을 수 없어요." });
  function privateRead(
    run: (req: Request, res: Response, id: number) => unknown,
  ): RequestHandler {
    return (req, res) => {
      const viewer = db.getSession(sessionKey(req));
      if (!viewer) {
        res.status(401).json({ error: "로그인 후 전적을 확인해 주세요." });
        return;
      }
      run(req, res, viewer.id);
    };
  }
  const withFilter = (
    run: (req: Request, res: Response, id: number, f: RankFilter) => unknown,
  ) =>
    privateRead((req, res, id) => {
      const f = filter(req, id);
      if (!f)
        return res
          .status(400)
          .json({ error: "게임과 전적 필터를 확인해 주세요." });
      return run(req, res, id, f);
    });
  router.get(
    "/me",
    withFilter((_req, res, id, f) => res.json(db.rank.profile(id, f))),
  );
  router.get(
    "/standings",
    withFilter((_req, res, id, f) =>
      res.json({ entries: db.rank.standings(id, f), filter: f }),
    ),
  );
  router.get(
    "/rivals/:username",
    withFilter((req, res, id, f) => {
      const target = req.params.username;
      if (typeof target !== "string" || !usernamePattern.test(target))
        return absent(res);
      const data = db.rank.rival(id, target.toLowerCase(), f);
      return data ? res.json(data) : absent(res);
    }),
  );
  router.get(
    "/results/:matchId",
    privateRead((req, res, id) => {
      const key = req.params.matchId;
      if (typeof key !== "string" || !/^[-a-f0-9]{36}$/i.test(key))
        return absent(res);
      const result = db.rank.personal(key, id);
      if (result) return res.json(result);
      return absent(res);
    }),
  );
  router.post(
    "/preferences",
    sameOrigin,
    express.json({ limit: "1kb", inflate: false }),
    privateRead((req, res, id) => {
      if (
        !req.is("application/json") ||
        !req.body ||
        typeof req.body !== "object"
      )
        return res.status(400).json({ error: "설정 값을 확인해 주세요." });
      const { friendsVisible, playful, titleId } =
        req.body as Partial<RankPreferences>;
      if (
        (friendsVisible !== undefined && typeof friendsVisible !== "boolean") ||
        (playful !== undefined && typeof playful !== "boolean") ||
        (titleId !== undefined &&
          titleId !== null &&
          (typeof titleId !== "string" || !/^[-a-z0-9]{1,40}$/.test(titleId)))
      )
        return res.status(400).json({ error: "설정 값을 확인해 주세요." });
      const patch = {
        ...(friendsVisible !== undefined ? { friendsVisible } : {}),
        ...(playful !== undefined ? { playful } : {}),
        ...(titleId !== undefined ? { titleId } : {}),
      };
      const data = db.rank.setPreferences(id, patch);
      if (!data)
        return res.status(400).json({ error: "아직 얻지 못한 칭호예요." });
      return res.json(data);
    }),
  );
  return router;
}
