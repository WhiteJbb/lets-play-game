import { expect, test, type Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import express from "express";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { seasonKst } from "../server/rank-rules.ts";
import type { Reply, Request, Snapshot } from "../shared/games.ts";

test.use({
  viewport: { width: 1440, height: 900 },
  actionTimeout: 14000,
  reducedMotion: "reduce",
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--no-sandbox", "--disable-webgl", "--disable-gpu"],
  },
});

test("six authenticated seats retain layout and get explicit, game-specific rank consent", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(120000);
  const names = ["모카긴닉네임일이삼", "누리", "보름", "유자", "진주", "라떼"];
  const users = [
    "rank_moka",
    "rank_nuri",
    "rank_boreum",
    "rank_yuja",
    "rank_jinju",
    "rank_latte",
  ];
  const directory = mkdtempSync(join(tmpdir(), "table-rank-lobby-"));
  const dbPath = join(directory, "rank.db");
  const inviteCode = randomBytes(25).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath,
    signupInviteCode: inviteCode,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const ad = server.address();
  if (!ad || typeof ad === "string") throw Error("fixture listener");
  const origin = "http://127.0.0.1:" + ad.port;
  const clients: { socket: Socket; view?: Snapshot }[] = [];
  let friendPage: Page | undefined;
  const command = (socket: Socket, data: Request): Promise<Reply> =>
    socket.timeout(8000).emitWithAck("request", data);
  async function signIn(index: number) {
    const response = await fetch(origin + "/api/register", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({
        username: users[index],
        password: "local rank club passphrase",
        inviteCode,
      }),
    });
    expect(response.status).toBe(201);
    const cookie = response.headers.get("set-cookie")!.split(";", 1)[0];
    expect((await fetch(origin + "/api/account/nickname",{method:"POST",headers:{Origin:origin,Cookie:cookie,"Content-Type":"application/json"},body:JSON.stringify({displayName:names[index]})})).status).toBe(200);
    return cookie;
  }
  function socket(cookie?: string) {
    const link: { socket: Socket; view?: Snapshot } = {
      socket: io(origin, {
        transports: ["websocket"],
        extraHeaders: {
          Origin: origin,
          ...(cookie ? { Cookie: cookie } : {}),
        },
      }),
    };
    link.socket.on("state", (snapshot: Snapshot) => {
      link.view = snapshot;
    });
    clients.push(link);
    return link;
  }
  async function resumeIn(p: Page, cookie: string, value: Reply) {
    const [name, token] = cookie.split("=", 2);
    await p
      .context()
      .addCookies([
        { name, value: token, url: origin, httpOnly: true, sameSite: "Strict" },
      ]);
    await p.addInitScript(
      ({ code, token, origin }) => {
        if (
          location.origin === origin &&
          !sessionStorage.getItem("hanpan.seat")
        )
          sessionStorage.setItem(
            "hanpan.seat",
            JSON.stringify({ code, token }),
          );
      },
      { code: value.code, token: value.token, origin },
    );
    await p.goto(origin + "/?room=" + value.code, {
      waitUntil: "domcontentloaded",
    });
    await expect(p.locator(".waitingRoundTable")).toBeVisible({
      timeout: 28000,
    });
  }
  const own = () => page.locator('.waitingSeat[data-own="true"]');
  const lobby = () => page.locator(".waitingTableScene");
  const gameMode = (p: Page, name: string) =>
    p
      .getByRole("group", { name: "경기 모드" })
      .getByRole("button", { name, exact: true });
  try {
    const cookies = [];
    for (let i = 0; i < 6; i++) cookies.push(await signIn(i));
    // Restore only the supplied synthetic setup in an ephemeral database.
    const db = new DatabaseSync(dbPath);
    try {
      const who = db.prepare("SELECT id FROM users WHERE username=?");
      const insert = db.prepare(
        "INSERT INTO rank_ladders(user_id,game,division,season,rp,peak,played,changed) VALUES (?,?,?,?,?,?,?,?)",
      );
      const season = seasonKst(Date.now());
      const scores = [1392, 1458, 1266, 1131, 2036, 1110];
      for (let i = 0; i < 6; i++) {
        const id = Number(who.get(users[i])!.id);
        insert.run(
          id,
          "one",
          "solo",
          season,
          scores[i],
          i === 5 ? null : scores[i],
          i === 5 ? 3 : 6,
          Date.now(),
        );
        insert.run(id, "yacht", "solo", season, 1100, null, 2, Date.now());
      }
      db.prepare(
        "INSERT INTO friendships(sender,recipient,accepted) VALUES (?,?,1)",
      ).run(who.get(users[0])!.id, who.get(users[1])!.id);
    } finally {
      db.close();
    }
    const host = socket(cookies[0]);
    const seat = await command(host.socket, {
      kind: "create",
      game: "one",
      name: names[0],
    });
    expect(seat.error).toBeUndefined();
    const seats = [seat];
    for (let i = 1; i < 6; i++) {
      const guest = socket(cookies[i]);
      const value = await command(guest.socket, {
        kind: "join",
        code: seat.code,
        name: names[i],
      });
      expect(value.error).toBeUndefined();
      seats.push(value);
    }
    await resumeIn(page, cookies[0], seats[0]);
    // Every seat runs through real authenticated Socket.IO; the second browser can independently consent.
    friendPage = await browser.newPage();
    await resumeIn(friendPage, cookies[1], seats[1]);
    await expect(lobby().locator(".waitingRankSeatProfile")).toHaveCount(6);
    await expect(gameMode(page, "일반전")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(own().locator(".waitingRankGrade")).toHaveText("골드 I");
    await expect(
      page.locator(".waitingRankGrade").filter({ hasText: "그랜드마스터" }),
    ).toHaveCount(1);
    await expect(
      page.locator(".waitingRankGrade").filter({ hasText: "배치 3/5" }),
    ).toHaveCount(1);
    await expect(lobby().getByText("1,110")).toHaveCount(0);
    await expect(lobby().getByText("1,392")).toHaveCount(0);
    for (const [width, height] of [
      [1440, 900],
      [1920, 1080],
      [1280, 720],
    ]) {
      await page.setViewportSize({ width, height });
      await expect(
        lobby().getByRole("button", { name: "게임 변경" }),
      ).toBeInViewport({ ratio: 1 });
      await expect(own().locator(".waitingSeatCard")).toBeInViewport({
        ratio: 1,
      });
      await expect(own().locator(".waitingSeatPin")).toBeInViewport({
        ratio: 0.999, // Chromium fractional-pixel intersection can be 0.9999986.
      });
      const metrics = await lobby().evaluate((scene) => {
        const at = (x: string) =>
          scene.querySelector(x)!.getBoundingClientRect();
        const table = at(".waitingPackage"),
          title = at(".waitingTableHeading"),
          tools = at(".waitingControls");
        const seats = Array.from(scene.querySelectorAll(".waitingSeat")).map(
          (x) => x.getBoundingClientRect(),
        );
        const gap =
          at(".waitingControls").top -
          at('.waitingSeat[data-own="true"] .waitingSeatCard').bottom;
        return {
          bottom: tools.bottom,
          width: document.documentElement.scrollWidth,
          gap,
          titleGap: Math.min(...seats.map((r) => r.top)) - title.bottom,
          namesFit: [...scene.querySelectorAll<HTMLElement>(".waitingRankNameRow strong")].every((name) => name.scrollWidth <= name.clientWidth),
          coverOverlap: seats.some(
            (r) =>
              r.left < table.right &&
              r.right > table.left &&
              r.top < table.bottom &&
              r.bottom > table.top,
          ),
        };
      });
      expect(metrics).toEqual(expect.objectContaining({ coverOverlap: false }));
      expect(metrics.bottom).toBeLessThanOrEqual(height);
      expect(metrics.width).toBeLessThanOrEqual(width);
      expect(metrics.gap).toBeGreaterThanOrEqual(12);
      expect(metrics.titleGap).toBeGreaterThanOrEqual(12);
      expect(metrics.namesFit).toBe(true);
      if (process.env.RANK_CAPTURE)
        await page.screenshot({ path: info.outputPath(`waiting-six-${width}.png`) });
    }
    await own().locator(".waitingRankSeatTarget").focus();
    await expect(own().getByRole("tooltip")).toBeVisible();
    await expect(own().getByRole("tooltip")).toContainText("시즌 최고");
    await page.keyboard.press("Escape");
    await expect(own().getByRole("tooltip")).toBeHidden();
    await gameMode(page, "랭크전").click();
    await expect(lobby().getByText("랭크 동의 1/6")).toBeVisible();
    await expect(lobby().locator(".waitingControls")).toBeInViewport({ ratio: 1 });
    if (process.env.RANK_CAPTURE)
      await page.screenshot({ path: info.outputPath("waiting-consent-1280.png") });
    await expect(
      lobby().getByRole("button", { name: "랭크 동의 대기", exact: true }),
    ).toBeDisabled();
    await friendPage
      .getByRole("button", { name: "점수 반영에 동의", exact: true })
      .click();
    await expect(lobby().getByText("랭크 동의 2/6")).toBeVisible();
    for (let i = 2; i < 6; i++) {
      const peer = clients[i];
      expect(
        (
          await command(peer.socket, {
            kind: "rankReady",
            rev: peer.view?.rev,
            ready: true,
          })
        ).error,
      ).toBeUndefined();
    }
    await expect(lobby().getByText("전원 랭크전 동의 완료")).toBeVisible();
    await expect(
      lobby().getByRole("button", { name: "게임 시작", exact: true }),
    ).toBeEnabled();
    await page.setViewportSize({ width: 1440, height: 900 });
    if (process.env.RANK_CAPTURE)
      await page.screenshot({ path: info.outputPath("rank-waiting-1440.png") });
    await page.getByRole("button", { name: "게임 변경", exact: true }).click();
    await page
      .getByRole("dialog", { name: "게임 고르기" })
      .getByRole("button", { name: /^요트 다이스 · / })
      .click();
    await expect(
      lobby().getByRole("heading", { name: "요트 다이스", exact: true }),
    ).toBeVisible();
    await expect(own().locator(".waitingRankGrade")).toHaveText("배치 2/5");
    await expect(lobby().getByText("전원 랭크전 동의 완료")).toHaveCount(0);
    await expect(
      lobby().getByRole("button", { name: "랭크 동의 대기", exact: true }),
    ).toBeDisabled();
    await gameMode(page, "일반전").click();
    await expect(
      lobby().getByRole("button", { name: "게임 시작", exact: true }),
    ).toBeEnabled();
    await expect(own().locator(".waitingRankGrade")).toHaveText("배치 2/5");
    const leaving = clients[5];
    expect(
      (await command(leaving.socket, { kind: "leave", rev: leaving.view?.rev }))
        .error,
    ).toBeUndefined();
    await expect(
      page.locator('[data-waiting-seat="5"]').getByText("빈 자리"),
    ).toBeVisible();
    const guest = socket();
    expect(
      (
        await command(guest.socket, {
          kind: "join",
          code: seat.code,
          name: "외부손님",
        })
      ).error,
    ).toBeUndefined();
    await expect(
      page.locator('[data-waiting-seat="5"] .waitingRankGrade'),
    ).toHaveText("게스트");
    const guestTarget = page.locator('[data-waiting-seat="5"] button.waitingRankSeatTarget');
    await guestTarget.click();
    await expect(page.locator(".seatContactDialog")).toContainText("게스트는 친구로 추가할 수 없어요.");
    await expect(page.locator(".seatContactDialog").getByRole("button", { name: "친구 추가", exact: true })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(guestTarget).toBeFocused();
    await expect(gameMode(page, "랭크전")).toBeDisabled();
    await gameMode(page, "일반전").focus();
    await expect(page.locator(".waitingModeDescription")).toContainText(
      /게스트|계정|로그인/,
    );
    await expect(
      lobby().getByRole("button", { name: "게임 시작", exact: true }),
    ).toBeEnabled();
  } finally {
    clients.forEach(({ socket }) => socket.disconnect());
    await friendPage?.close();
    server.closeAllConnections();
    await stop();
    rmSync(directory, { recursive: true, force: true });
  }
});
