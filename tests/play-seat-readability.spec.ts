import { expect, test } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import type { Reply, Request, Snapshot } from "../shared/games.ts";

test.use({
  viewport: { width: 1280, height: 720 },
  actionTimeout: 15000,
  reducedMotion: "reduce",
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--no-sandbox", "--disable-webgl", "--disable-gpu"],
  },
});

test("six connected long names, card counts and current turn stay legible in fullscreen", async ({
  page,
}, info) => {
  test.setTimeout(110000);
  const inviteCode = randomBytes(32).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: inviteCode,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("test listener");
  const origin = "http://127.0.0.1:" + address.port;
  const clients: Socket[] = [];
  let state: Snapshot | undefined;
  const makeSocket = (cookie?: string) => {
    const client = io(origin, {
      transports: ["websocket"],
      extraHeaders: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}) },
    });
    clients.push(client);
    return client;
  };
  const req = (socket: Socket, msg: Request): Promise<Reply> =>
    socket.timeout(7500).emitWithAck("request", msg);
  const names = [
    "긴이름민트가나다라",
    "Mangoooo77",
    "누리테이블리더12",
    "MokaDesk99",
    "여울팀장가나다",
    "Yuja567890",
  ];
  const cardCourt = page.locator(".cardCourt");
  const finish = page.locator(".roomStage");
  try {
    const signup = await page.request.post(origin + "/api/register", {
      headers: { Origin: origin },
      data: {
        username: "seat_readable",
        password: "instrumented seat fixture pass",
        inviteCode,
      },
    });
    expect(signup.status()).toBe(201);
    const cookie = (await page.context().cookies(origin))
      .map((c) => c.name + "=" + c.value)
      .join("; ");
    const host = makeSocket(cookie);
    host.on("state", (s: Snapshot) => {
      state = s;
    });
    const seat = await req(host, {
      kind: "create",
      game: "one",
      name: names[0],
    });
    expect(seat.error).toBeUndefined();
    for (const name of names.slice(1))
      expect(
        (await req(makeSocket(), { kind: "join", code: seat.code, name }))
          .error,
      ).toBeUndefined();
    await expect.poll(() => state?.players.length).toBe(6);
    expect(
      (await req(host, { kind: "start", rev: state!.rev })).error,
    ).toBeUndefined();
    await page.addInitScript(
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
      { origin, code: seat.code, token: seat.token },
    );
    await page.goto(origin + "/?room=" + seat.code, {
      waitUntil: "domcontentloaded",
    });
    await expect(cardCourt.locator(".tableSeat")).toHaveCount(5, {
      timeout: 24000,
    });
    host.disconnect(); // the authenticated browser resumed the same real seat
    const measure = () =>
      cardCourt.evaluate((root) => {
        const unique = [
          ...root.querySelectorAll(
            ".playSeatIdentity > strong,.selfTag > strong",
          ),
        ];
        const avatar = [...root.querySelectorAll("[data-play-seat-avatar]")];
        return {
          sizes: unique.map((n) =>
            Number.parseFloat(getComputedStyle(n).fontSize),
          ),
          faces: avatar.map((n) => n.getBoundingClientRect().width),
          inViewport: unique.every((n) => {
            const r = n.getBoundingClientRect();
            return (
              r.width >= 26 &&
              r.x >= 0 &&
              r.right <= innerWidth + 1 &&
              r.y >= 0 &&
              r.bottom <= innerHeight + 1
            );
          }),
          body: document.documentElement.scrollWidth,
        };
      });
    let earlier = 0;
    for (const [width, height] of [
      [1280, 720],
      [1440, 900],
      [1920, 1080],
      [2560, 1080],
    ]) {
      await page.setViewportSize({ width, height });
      const normal = await measure();
      await page
        .getByRole("button", { name: "전체 화면", exact: true })
        .click();
      await expect(finish).toHaveClass(/immersive/);
      const full = await measure();
      console.log("One Card connected seat fit", {
        width,
        height,
        mode: await finish.getAttribute("data-fullscreen"),
        minName: Math.min(...full.sizes),
        avatar: Math.min(...full.faces),
      });
      expect(full.sizes).toHaveLength(6);
      expect(full.faces).toHaveLength(6);
      expect(Math.min(...full.sizes)).toBeGreaterThanOrEqual(13);
      expect(Math.max(...full.sizes) - Math.min(...full.sizes)).toBeLessThan(
        0.1,
      );
      expect(Math.min(...full.sizes)).toBeGreaterThanOrEqual(
        Math.min(...normal.sizes) - 0.1,
      );
      expect(Math.min(...full.sizes)).toBeGreaterThan(earlier);
      earlier = Math.min(...full.sizes);
      expect(full.inViewport).toBe(true);
      expect(full.body).toBeLessThanOrEqual(width);
      expect(Math.max(...full.faces) - Math.min(...full.faces)).toBeLessThan(1);
      for (const name of names.slice(1))
        await expect(
          cardCourt
            .locator(".playSeatIdentity strong")
            .filter({ hasText: name }),
        ).toHaveAttribute("title", name);
      await expect(cardCourt.locator(".selfTag strong")).toContainText(
        names[0],
      );
      await expect(cardCourt.locator(".selfTag small")).toHaveText("7장");
      await expect(cardCourt.locator(".handCaption")).not.toContainText("7장");
      if ((width === 1280 || width === 1440) && process.env.PLAY_SEAT_CAPTURE) {
        await page.screenshot({
          path: info.outputPath("one-card-seats-" + width + ".png"),
        });
      }
      if ((await finish.getAttribute("data-fullscreen")) === "native")
        await page.evaluate(() => document.exitFullscreen());
      else
        await page
          .getByRole("button", { name: "집중 모드 종료", exact: true })
          .click();
      await expect(finish).toHaveAttribute("data-fullscreen", "normal");
    }
    clients[1].disconnect();
    await expect(
      cardCourt.locator(".tableSeat").filter({ hasText: names[1] }),
    ).toContainText("연결 끊김");
  } finally {
    clients.forEach((c) => c.disconnect());
    server.closeAllConnections();
    await stop();
  }
});
