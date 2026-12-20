import { test, expect } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { serveBuildAssets } from "../server/static-assets.ts";
import { serveGamePages } from "../server/share-preview.ts";
import type { Up, Down, Request, Reply, Snapshot } from "../shared/games.ts";

test("admin real bootstrap, live rooms, two tabs, visitor isolation and desktop layout", async ({
  page,
  browser,
}, info) => {
  const folder = mkdtempSync(join(tmpdir(), "admin-ui-"));
  const dbPath = join(folder, "status.sqlite");
  const password = randomBytes(18).toString("hex");
  const bootstrap = spawnSync(
    process.execPath,
    ["server/admin.ts", "--stdin"],
    {
      env: { ...process.env, DB_PATH: dbPath, ADMIN_USERNAME: "operator" },
      input: password + "\n",
      encoding: "utf8",
    },
  );
  expect(bootstrap.status, bootstrap.stderr).toBe(0);
  const signupInviteCode = randomBytes(32).toString("base64url");
  const app = createApp({ dbPath, signupInviteCode });
  app.app.use("/assets", serveBuildAssets("dist/assets"));
  app.app.use(serveGamePages("dist"));
  app.server.listen(0, "127.0.0.1");
  await once(app.server, "listening");
  const addr = app.server.address();
  if (!addr || typeof addr === "string") throw Error("port");
  const origin = `http://127.0.0.1:${addr.port}`;
  const sockets: Socket<Down, Up>[] = [];
  const failures: string[] = [];
  page.on("pageerror", (e) => failures.push(e.message));
  async function connect(cookie = "") {
    const s: Socket<Down, Up> = io(origin, {
      forceNew: true,
      extraHeaders: { Cookie: cookie },
    });
    sockets.push(s);
    let state: Snapshot;
    s.on("state", (x) => (state = x));
    await new Promise<void>((r) => s.once("connect", r));
    const raw = (m: Request) =>
      new Promise<Reply>((r) => s.emit("request", m, r));
    return {
      raw,
      async req(m: Request) {
        await raw({ kind: "sync" });
        return raw({ ...m, rev: state.rev });
      },
    };
  }
  try {
    await page.goto(origin + "/?admin=1");
    await expect(
      page.getByRole("heading", { name: "관리자 전용 화면이에요" }),
    ).toBeVisible();
    expect(
      (await page.request.get(origin + "/api/admin/status")).status(),
    ).toBe(401);
    await page.getByRole("button", { name: "계정 확인 / 로그인" }).click();
    await page.getByLabel("아이디", { exact: true }).fill("operator");
    await page.getByLabel("비밀번호", { exact: true }).fill(password);
    await page.getByRole("button", { name: "로그인하기" }).click();
    await expect(
      page.getByRole("heading", { name: "내 전적", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "계정 창 닫기" }).click();
    await expect(
      page.getByRole("heading", { name: "게임방", exact: false }),
    ).toBeVisible();
    const reg = await fetch(origin + "/api/register", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "friend",
        password,
        inviteCode: signupInviteCode,
      }),
    });
    expect(reg.status).toBe(201);
    const cookie = reg.headers.get("set-cookie")!.split(";")[0];
    const a = await connect(cookie),
      b = await connect();
    await connect(cookie);
    const made = await a.raw({ kind: "create", game: "chess" });
    expect(made.code).toBeTruthy();
    await b.raw({ kind: "join", code: made.code!, name: "친구 게스트" });
    expect((await a.req({ kind: "start" })).error).toBeUndefined();
    await page.getByRole("button", { name: "새로고침" }).click();
    await expect(
      page.getByText("진행 중 1개 방.", { exact: false }),
    ).toBeVisible();
    await expect(page.locator(".opsRoom")).toHaveCount(1);
    await expect(page.locator(".opsRoster")).toContainText("친구 게스트");
    await expect(
      page.locator(".opsPerson").filter({ hasText: "@friend" }),
    ).toContainText("2개 탭/기기");
    for (const viewport of [
      { width: 1280, height: 720 },
      { width: 1920, height: 1080 },
    ]) {
      await page.setViewportSize(viewport);
      await expect(
        page.getByRole("button", { name: "새로고침" }),
      ).toBeInViewport();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBeTruthy();
      await page.screenshot({
        path: info.outputPath(`admin-${viewport.width}.png`),
        fullPage: true,
      });
    }
    // Separate unauthenticated browser must never see room or user data.
    const visitor = await browser.newContext();
    const vp = await visitor.newPage();
    await vp.goto(origin + "/?admin=1");
    await expect(
      vp.getByRole("heading", { name: "관리자 전용 화면이에요" }),
    ).toBeVisible();
    await expect(vp.locator(".opsRoom")).toHaveCount(0);
    expect((await vp.request.get(origin + "/api/admin/status")).status()).toBe(
      401,
    );
    await visitor.close();
    await page.request.post(origin + "/api/logout", {
      headers: { Origin: origin },
    });
    await page.getByRole("button", { name: "새로고침" }).click();
    await expect(
      page.getByRole("heading", { name: "관리자 전용 화면이에요" }),
    ).toBeVisible();
    await expect(page.locator(".opsRoom")).toHaveCount(0);
    expect(failures).toEqual([]);
  } finally {
    sockets.forEach((s) => s.close());
    await app.stop();
    rmSync(folder, { recursive: true, force: true });
  }
});
