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
import type { Reply, Request } from "../shared/games.ts";

test.use({
  reducedMotion: "reduce",
  viewport: { width: 1440, height: 900 },
  actionTimeout: 12000,
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--disable-gpu", "--disable-webgl"],
  },
});
const playerNames = ["긴이름있는모카", "솔", "별", "보름", "민트", "두부"];
const tiers = ["bronze", "silver", "gold", "platinum", "diamond", "master"];
const portrait = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAFIAAAA8CAIAAAB6sHrmAAABfklEQVR42u2YMW4CQQxF2S9qTkEkilQpEUhIUSqaHIIqN0iRKgU3oOIQ9IgqEWUuwGUokFCEZrU7s/bYnvF0u4Kx3/xvyzvNdL0a1bcwqnI5tmM7tmM7tmObXOP8IQ9vT8H378dLthyabFNaG60Ifw7s/sDZ4KGTecgfhdWmyptDdihnZpIdypmZNvRxRbEnybeFCWbyzd3kuqWmDeFqO7ZOhxMGcrUd27EF1ullUR32jZmbHGp1ZiVHVd5Whx1k5jsIykultEGik+317/f/I8kdE/Qbm0NzVFLMjNhR9otivv+Y6hYVVnSmtUYzeZ7RIp03Sz6Ar4+tUrXn+x8+0b53n/ZMLtjDcmAHBadiJhGcS+0Hclqdh5PTtzSmaqRtbzDKrLelcTMP2R+mdU6OAuveTouFAuo5ISKsM8ubXJA5NjSK0TkqAYJxRZWxe84wKKyYe+aDkphz1LZa5j6JoUidO9Mz/AU2pL2NBWMLHhC72rIOajt0k9hRBxQkvwITSIINIZy8ywAAAABJRU5ErkJggg==",
  "base64",
);
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const avatar = (p: Page, seat = 0) =>
  p.locator(
    `.waitingSeat[data-waiting-seat="${seat}"] .waitingSeatCoin.seatAvatar`,
  );

async function inspectPins(p: Page, available: string[]) {
  const pins = p.locator(".waitingRoundTable .waitingSeatPin");
  await expect(pins).toHaveCount(6);
  await expect
    .poll(() =>
      pins.evaluateAll((images) =>
        images.every(
          (node) =>
            node instanceof HTMLImageElement &&
            node.complete &&
            node.naturalWidth === 128,
        ),
      ),
    )
    .toBe(true);

  const values = await pins.evaluateAll((images) =>
    images.map((pin) => {
      const icon = pin as HTMLImageElement;
      const profile = icon.closest(".waitingRankSeatProfile")!;
      const coin = profile.querySelector(".waitingSeatCoin")!;
      const plate = profile.querySelector(".waitingSeatCard")!;
      const bounds = icon.getBoundingClientRect();
      const lower = plate.getBoundingClientRect();
      const face = coin.getBoundingClientRect();
      return {
        tier: icon.dataset.tierPin!,
        loaded: icon.complete && icon.naturalWidth === 128,
        onTop:
          Number(getComputedStyle(icon).zIndex) >
          Number(getComputedStyle(coin).zIndex),
        plateOutsideAvatar: lower.top >= face.bottom + 2,
        noInitials: !(coin.textContent ?? "").trim(),
        fits:
          bounds.left >= 0 &&
          bounds.right <= innerWidth &&
          bounds.top >= 0 &&
          bounds.bottom <= innerHeight,
        overlapsAvatarCorner:
          bounds.left < face.right &&
          bounds.right > face.right &&
          bounds.top < face.top &&
          bounds.bottom > face.top,
      };
    }),
  );
  for (const id of available)
    expect(values.find((entry) => entry.tier === id)).toMatchObject({
      loaded: true,
      onTop: true,
      plateOutsideAvatar: true,
      noInitials: true,
      fits: true,
      overlapsAvatarCorner: true,
    });
}

test("seated avatars update from account save/remove without touching rank or host; all pin tiers stay in front", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(150000);
  const root = mkdtempSync(join(tmpdir(), "tn5-avatar-live-"));
  const dbPath = join(root, "test.sqlite");
  const signupInviteCode = randomBytes(30).toString("base64url");
  const { app, server, stop } = createApp({ dbPath, signupInviteCode });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error("fixture listener");
  const origin = "http://127.0.0.1:" + address.port;
  const sockets: Socket[] = [];
  const errors: string[] = [];
  let peer: Page | undefined;

  async function resume(p: Page, cookie: string, reply: Reply) {
    const [name, value] = cookie.split("=", 2);
    await p
      .context()
      .addCookies([
        { url: origin, name, value, httpOnly: true, sameSite: "Strict" },
      ]);
    await p.addInitScript(
      ({ origin, code, token }) => {
        if (
          location.origin === origin &&
          !sessionStorage.getItem("hanpan.seat")
        )
          sessionStorage.setItem(
            "hanpan.seat",
            JSON.stringify({ code, token }),
          );
      },
      { origin, code: reply.code, token: reply.token },
    );
    await p.bringToFront();
    await p.goto(origin + "/?room=" + reply.code, {
      waitUntil: "domcontentloaded",
    });
    await expect(p.locator(".waitingRankSeatProfile")).toHaveCount(6, {
      timeout: 33000,
    });
  }

  function ratings(second = false) {
    const db = new DatabaseSync(dbPath);
    try {
      const now = Date.now(),
        season = seasonKst(now);
      const users = db.prepare("SELECT id FROM users ORDER BY id").all();
      const assign = db.prepare(
        "INSERT INTO rank_ladders(user_id,game,division,season,rp,peak,played,changed) VALUES(?, 'one', 'solo', ?, ?, ?, ?, ?) ON CONFLICT(user_id,game,division,season) DO UPDATE SET rp=excluded.rp,peak=excluded.peak,played=excluded.played,changed=excluded.changed",
      );
      for (const [i, entry] of users.entries()) {
        const rp = (
          second
            ? [1100, 2050, 1210, 1420, 1630, 1810]
            : [930, 1050, 1210, 1420, 1630, 1810]
        )[i];
        const played = second && i === 0 ? 3 : 6;
        assign.run(
          entry.id!,
          season,
          rp,
          played === 6 ? rp : null,
          played,
          now,
        );
      }
    } finally {
      db.close();
    }
  }

  try {
    const cookies: string[] = [];
    for (const [i] of playerNames.entries()) {
      const response = await fetch(origin + "/api/register", {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "avatar_account_" + i,
          password: "table avatar fixture password",
          inviteCode: signupInviteCode,
        }),
      });
      expect(response.status).toBe(201);
      const cookie = response.headers.get("set-cookie")!.split(";", 1)[0];
      cookies.push(cookie);
      // Authenticated rooms use the saved profile name, not the join payload.
      expect((await fetch(origin + "/api/account/nickname", {
        method: "POST",
        headers: { Origin: origin, Cookie: cookie, "Content-Type": "application/json" },
        body: JSON.stringify({ displayName: playerNames[i] }),
      })).status).toBe(200);
    }
    ratings();
    const seats: Reply[] = [];
    for (const [i, cookie] of cookies.entries()) {
      const socket = io(origin, {
        transports: ["websocket"],
        extraHeaders: { Origin: origin, Cookie: cookie },
      });
      sockets.push(socket);
      const request: Request =
        i === 0
          ? { kind: "create", game: "one", name: playerNames[i] }
          : { kind: "join", code: seats[0].code, name: playerNames[i] };
      const reply: Reply = await socket
        .timeout(8000)
        .emitWithAck("request", request);
      expect(reply.error).toBeUndefined();
      seats.push(reply);
    }
    peer = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on("pageerror", (error) => errors.push(error.message));
    peer.on("pageerror", (error) => errors.push(error.message));
    await resume(peer, cookies[1], seats[1]);
    await resume(page, cookies[0], seats[0]);
    await expect(
      page
        .locator(".waitingRankNameRow strong")
        .filter({ hasText: playerNames[0] }),
    ).toBeVisible();
    await expect(avatar(page)).toHaveAttribute("data-avatar-kind", "person");
    await expect(avatar(peer)).toHaveAttribute("data-avatar-kind", "person");

    const desktops = [
      { width: 1280, height: 720 },
      { width: 1440, height: 900 },
      { width: 1920, height: 1080 },
    ];
    for (const viewport of desktops) {
      await page.setViewportSize(viewport);
      await inspectPins(page, tiers);
    }
    ratings(true);
    await button(page, "랭크전").click();
    await expect(
      page.locator('.waitingSeat[data-waiting-seat="0"] .waitingSeatPin'),
    ).toHaveAttribute("data-tier-pin", "unplaced");
    await expect(
      page.locator('.waitingSeat[data-waiting-seat="1"] .waitingSeatPin'),
    ).toHaveAttribute("data-tier-pin", "grandmaster");
    for (const viewport of desktops) {
      await page.setViewportSize(viewport);
      await inspectPins(page, [
        "unplaced",
        "grandmaster",
        "gold",
        "platinum",
        "diamond",
        "master",
      ]);
    }
    // Work in the pre-existing account dialog; selection alone never updates peers.
    await page.setViewportSize(desktops[1]);
    await button(page, "내 전적").click();
    const profile = page.getByRole("dialog", { name: "내 전적" });
    await profile.locator(".accountProfileEditor > summary").click();
    const settings = profile.getByRole("region", { name: "프로필 사진" });
    const firstPick = page.waitForEvent("filechooser");
    await button(page, "사진 추가").click();
    await (
      await firstPick
    ).setFiles({ name: "sample.png", mimeType: "image/png", buffer: portrait });
    await expect(settings.locator(".accountPhoto")).toHaveAttribute(
      "data-avatar-kind",
      "photo",
    );
    await expect(avatar(peer)).toHaveAttribute("data-avatar-kind", "person");
    await button(page, "사진 저장").click();
    await expect(settings.getByRole("status")).toHaveText(
      "프로필 사진을 저장했어요.",
    );
    await expect(avatar(peer)).toHaveAttribute("data-avatar-kind", "photo");
    await peer.bringToFront();
    const image = avatar(peer).locator("img");
    await expect
      .poll(() =>
        image.evaluate(
          (node: HTMLImageElement) =>
            node.complete && node.naturalWidth === 256,
        ),
      )
      .toBe(true);
    const path = await image.getAttribute("src");
    expect(path).toMatch(/^\/api\/avatars\/[A-Za-z0-9_-]{32}$/);
    await page.bringToFront();
    await page.keyboard.press("Escape");
    await expect(avatar(page)).toHaveAttribute("data-avatar-kind", "photo");
    await expect(avatar(page).locator("img")).toHaveAttribute("src", path!);
    await expect(
      page
        .getByRole("group", { name: "경기 모드" })
        .getByRole("button", { name: "일반전", exact: true }),
    ).toBeVisible();
    if (process.env.AVATAR_STILLS === "1") {
      for (const viewport of desktops) {
        await page.setViewportSize(viewport);
        await page
          .locator(".waitingTableScene")
          .screenshot({
            path: info.outputPath("avatars-rank-" + viewport.width + ".png"),
            timeout: 8000,
          })
          .catch(() => {});
      }
    }
    await button(page, "내 전적").click();
    await profile.locator(".accountProfileEditor > summary").click();
    await profile.getByLabel("프로필 사진 파일").setInputFiles({
      name: "not-a-raster.svg",
      mimeType: "image/svg+xml",
      buffer: Buffer.from("<svg/>"),
    });
    await expect(settings.getByRole("alert")).toHaveText(
      "PNG, JPG, WebP 사진만 사용할 수 있어요.",
    );
    await expect(avatar(peer)).toHaveAttribute("data-avatar-kind", "photo");
    await button(page, "사진 삭제").click();
    await expect(settings.getByRole("status")).toHaveText(
      "기본 프로필로 바꿨어요.",
    );
    await expect(avatar(peer)).toHaveAttribute("data-avatar-kind", "person");
    await page.keyboard.press("Escape");
    await expect(avatar(page)).toHaveAttribute("data-avatar-kind", "person");
    expect((await peer.request.get(origin + path!)).ok()).toBe(false);
    expect(errors).toEqual([]);
  } finally {
    await peer?.close();
    for (const socket of sockets) socket.close();
    await stop();
    server.close();
    rmSync(root, { recursive: true, force: true });
  }
});
