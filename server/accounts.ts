import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { TLSSocket } from "node:tls";
import express from "express";
import type { Express, RequestHandler, ErrorRequestHandler } from "express";
import type { AccountResponse } from "../shared/account.ts";
import type { Database } from "./database.ts";

const sessionMs = 14 * 24 * 60 * 60 * 1000;
const usernamePattern = /^[A-Za-z0-9_]{3,20}$/;
const validInvite = (code: string) =>
  code.length >= 32 && code.length <= 128 && !/[^A-Za-z0-9_-]/.test(code);
const inviteHash = (code: string) => createHash("sha256").update(code).digest();
const windowMs = 10 * 60 * 1000;
const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const dummySalt = randomBytes(16);
const dummyHash = Buffer.alloc(32);

function hash(password: string, salt: Buffer) {
  // Async scrypt using the OWASP 64 MiB configuration.
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      32,
      { N: 2 ** 16, r: 8, p: 2, maxmem: 80 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
}

function attempts() {
  const entries = new Map<string, { count: number; expires: number }>();
  return {
    hit(key: string, max: number) {
      const now = Date.now();
      const old = entries.get(key);
      if (old && old.expires > now) {
        if (old.count >= max) return false;
        old.count++;
        return true;
      }
      if (entries.size >= 10000 && !old) return false;
      entries.set(key, { count: 1, expires: now + windowMs });
      return true;
    },
    sweep() {
      const now = Date.now();
      for (const [k, v] of entries) if (v.expires <= now) entries.delete(k);
    },
  };
}

export function accounts(
  app: Express,
  db: Database,
  allowInsecure: boolean,
  signupInviteCode?: string,
) {
  const limiter = attempts();
  const inviteDigest =
    signupInviteCode && validInvite(signupInviteCode)
      ? inviteHash(signupInviteCode)
      : undefined;

  let hashing = 0;
  const revokeListeners = new Set<(key: string) => void>();
  const revoked = (key: string | undefined) => {
    if (key) for (const fn of revokeListeners) fn(key);
  };

  function secure(req: IncomingMessage) {
    if ((req.socket as TLSSocket).encrypted) return true;
    const remote = req.socket.remoteAddress;
    return (
      !!remote &&
      !!app.get("trust proxy fn")(remote, 0) &&
      req.headers["x-forwarded-proto"] === "https"
    );
  }
  function origin(req: IncomingMessage) {
    const host = req.headers.host;
    if (!host || /[\s@/\\?#,]/.test(host)) return undefined;
    try {
      return new URL((secure(req) ? "https://" : "http://") + host).origin;
    } catch {
      return undefined;
    }
  }
  function enabled(req: IncomingMessage) {
    const host = origin(req);
    return (
      !!host &&
      (secure(req) ||
        allowInsecure ||
        /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host))
    );
  }
  const cookieName = (req: IncomingMessage) =>
    secure(req) ? "__Host-hanpan.sid" : "hanpan.sid";
  function sessionKey(req: IncomingMessage) {
    if (!enabled(req)) return;
    const name = cookieName(req) + "=";
    const selected = req.headers.cookie
      ?.split(";")
      .map((v) => v.trim())
      .filter((v) => v.startsWith(name));
    if (selected?.length !== 1) return;
    const token = selected[0].slice(name.length);
    return tokenPattern.test(token) ? digest(token) : undefined;
  }
  const api = express.Router();
  api.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  api.get("/account", (req, res) => {
    const user = db.getSession(sessionKey(req));
    res.json({
      enabled: enabled(req),
      registrationOpen: !!inviteDigest && enabled(req),
      profile: user ? db.profile(user) : null,
    } satisfies AccountResponse);
  });
  const sameOrigin: RequestHandler = (req, res, next) => {
    if (!enabled(req)) {
      res.status(403).json({
        error: "계정은 HTTPS 또는 이 컴퓨터의 localhost에서 사용할 수 있어요.",
      });
      return;
    }
    if (
      req.headers.origin !== origin(req) ||
      req.headers["sec-fetch-site"] === "cross-site"
    ) {
      res.status(403).json({ error: "이 페이지에서 다시 시도해 주세요." });
      return;
    }
    next();
  };
  const json = express.json({ limit: "1kb", inflate: false });
  function credentials(register: boolean): RequestHandler {
    return async (req, res) => {
      if (!req.is("application/json")) {
        res.status(415).json({ error: "입력 형식이 올바르지 않아요." });
        return;
      }
      const tooFast = () =>
        res
          .status(429)
          .set("Retry-After", "600")
          .json({ error: "시도 횟수가 많아요. 잠시 후 다시 시도해 주세요." });
      const ip = req.ip ?? "unknown";
      if (register && !limiter.hit("r:" + ip, 8)) {
        tooFast();
        return;
      }
      const { username: raw, password, inviteCode } = req.body ?? {};
      if (register) {
        if (!inviteDigest) {
          res
            .status(403)
            .json({
              error: "지금은 회원가입이 닫혀 있어요. 운영자에게 문의해 주세요.",
            });
          return;
        }
        const supplied =
          typeof inviteCode === "string" ? inviteCode.trim() : "";
        if (
          !validInvite(supplied) ||
          !timingSafeEqual(inviteDigest, inviteHash(supplied))
        ) {
          res
            .status(403)
            .json({
              error: supplied
                ? "가입 초대 코드가 맞지 않아요."
                : "가입 초대 코드를 입력해 주세요.",
            });
          return;
        }
      }
      const typed = typeof raw === "string" ? raw.trim() : "";
      const username = typed.toLowerCase();
      if (
        !usernamePattern.test(typed) ||
        typeof password !== "string" ||
        [...password].length < 12 ||
        Buffer.byteLength(password) > 128 ||
        /\p{Cs}/u.test(password)
      ) {
        res.status(400).json({
          error:
            "아이디는 영문·숫자·밑줄 3~20자, 비밀번호는 12자 이상(최대 128바이트)으로 입력해 주세요.",
        });
        return;
      }
      if (
        !register &&
        (!limiter.hit("l:" + ip, 30) || !limiter.hit("user:" + username, 8))
      ) {
        tooFast();
        return;
      }
      if (hashing >= 2) {
        res.status(503).set("Retry-After", "2").json({
          error: "로그인 요청을 처리 중이에요. 잠시 후 다시 시도해 주세요.",
        });
        return;
      }
      hashing++;
      try {
        let user;
        if (register) {
          const salt = randomBytes(16);
          const key = await hash(password, salt);
          user = db.createUser(
            username,
            "scrypt-v1:" + salt.toString("hex") + ":" + key.toString("hex"),
          );
          if (!user) {
            res.status(409).json({ error: "이미 사용 중인 아이디예요." });
            return;
          }
        } else {
          user = db.findUser(username);
          const stored = user?.password.match(
            /^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{64})$/,
          );
          const key = await hash(
            password,
            stored ? Buffer.from(stored[1], "hex") : dummySalt,
          );
          const matches = timingSafeEqual(
            key,
            stored ? Buffer.from(stored[2], "hex") : dummyHash,
          );
          if (!matches || !stored || !user) {
            res
              .status(401)
              .json({ error: "아이디 또는 비밀번호가 맞지 않아요." });
            return;
          }
        }
        const token = randomBytes(32).toString("base64url");
        const oldKey = sessionKey(req);
        db.rotateSession(
          digest(token),
          user.id,
          Date.now() + sessionMs,
          oldKey,
        );
        revoked(oldKey);
        res.cookie(cookieName(req), token, {
          httpOnly: true,
          secure: secure(req),
          sameSite: "strict",
          path: "/",
          maxAge: sessionMs,
        });
        res.status(register ? 201 : 200).json({
          enabled: true,
          registrationOpen: !!inviteDigest,
          profile: db.profile(user),
        } satisfies AccountResponse);
      } finally {
        hashing--;
      }
    };
  }
  api.post("/register", sameOrigin, json, credentials(true));
  api.post("/login", sameOrigin, json, credentials(false));
  api.post("/logout", sameOrigin, (req, res) => {
    const key = sessionKey(req);
    db.removeSession(key);
    revoked(key);
    res.clearCookie(cookieName(req), {
      httpOnly: true,
      secure: secure(req),
      sameSite: "strict",
      path: "/",
    });
    res.json({
      enabled: true,
      registrationOpen: !!inviteDigest,
      profile: null,
    } satisfies AccountResponse);
  });
  api.use((_req, res) => res.status(404).json({ error: "잘못된 요청이에요." }));
  const safeError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (
      error instanceof SyntaxError ||
      (error?.status >= 400 && error?.status < 500)
    ) {
      res.status(400).json({ error: "입력 내용을 확인해 주세요." });
      return;
    }
    // Don't log request bodies, cookies, database values, or parser error objects.
    console.error("한판: 계정 요청 처리 실패");
    res.status(500).json({
      error: "계정 서버에 문제가 생겼어요. 잠시 후 다시 시도해 주세요.",
    });
  };
  api.use(safeError);
  app.use("/api", api);
  return {
    origin,
    sessionKey,
    getUser: db.getSession,
    onRevoke(fn: (key: string) => void) {
      revokeListeners.add(fn);
      return () => revokeListeners.delete(fn);
    },
    sweep() {
      limiter.sweep();
      db.clearExpired();
    },
  };
}
export type Accounts = ReturnType<typeof accounts>;
