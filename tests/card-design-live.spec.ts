import { test, expect } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Sevens } from "../server/cards.ts";

test("Sevens six real seats keep placed faces inside lanes and the sorted rack stable", async ({
  browser,
}, info) => {
  const previous = start.sevens;
  start.sevens = (names) => {
    const game = new Sevens(names);
    const holder = game.turn;
    if (holder !== 0) {
      const at = game.hands[holder].indexOf(19);
      [game.hands[holder][at], game.hands[0][0]] = [game.hands[0][0], 19];
      game.hands[0].sort((a, b) => a - b);
    }
    game.turn = 0;
    return game;
  };
  const inviteCode = randomBytes(24).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: inviteCode,
  });
  app.use(express.static("dist"));
  const tcp = new Set<any>();
  server.on("connection", (s) => {
    tcp.add(s);
    s.on("close", () => tcp.delete(s));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin =
    "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const host = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    reducedMotion: "reduce",
  });
  const peer = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    reducedMotion: "reduce",
  });
  const sockets: Socket[] = [];
  try {
    const reg = await host.request.post(origin + "/api/register", {
      headers: { Origin: origin },
      data: {
        username: "card_design_host",
        password: "card design local test password",
        inviteCode,
      },
    });
    expect(reg.status()).toBe(201);
    await host.goto(origin);
    await host
      .getByRole("button", { name: "세븐스 2–6인", exact: true })
      .click();
    await host
      .getByRole("dialog")
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await expect(host.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
    const code = (await host.locator(".copy b").textContent())!.trim();
    await peer.goto(origin + "/?room=" + code);
    await peer.getByLabel("닉네임", { exact: true }).fill("함께보는친구");
    await peer.getByRole("button", { name: "입장하기", exact: true }).click();
    for (let i = 2; i < 6; i++) {
      const socket = io(origin, {
        transports: ["websocket"],
        forceNew: true,
        extraHeaders: { Origin: origin },
      });
      sockets.push(socket);
      const reply = await socket.timeout(5000).emitWithAck("request", {
        kind: "join",
        code,
        name: ["", "", "모카", "누리", "여울", "유자"][i],
      });
      expect(reply.error).toBeUndefined();
    }
    await host.getByRole("button", { name: "게임 시작", exact: true }).click();
    await expect(host.locator(".hand .paper")).toHaveCount(9);
    const before = (await host.locator(".hand .paper").first().boundingBox())!
      .width;
    await host.getByRole("button", { name: "♦7", exact: true }).click();
    await expect(host.locator(".hand .paper")).toHaveCount(8);
    expect(
      Math.abs(
        (await host.locator(".hand .paper").first().boundingBox())!.width -
          before,
      ),
    ).toBeLessThanOrEqual(1);
    await expect(peer.locator(".sevenScene .laid")).toHaveCount(1);
    for (const [width, height] of [
      [1280, 720],
      [1920, 1080],
    ]) {
      await host.setViewportSize({ width, height });
      for (const full of [false, true]) {
        if (full) {
          await host
            .getByRole("button", { name: "전체 화면", exact: true })
            .click();
          await expect(host.locator(".roomStage")).toHaveAttribute(
            "data-fullscreen",
            "native",
          );
        }
        await expect(host.locator(".sevenScene .laid .card")).toBeVisible();
        const bounds = await host.locator(".cardCourt").evaluate((n) => {
          const board = n.querySelector(".sevenScene")!.getBoundingClientRect();
          const far = n
            .querySelector('[data-court-slot="far"]')!
            .getBoundingClientRect();
          const cell = n
            .querySelector(".sevenScene .laid")!
            .getBoundingClientRect();
          const card = n
            .querySelector(".sevenScene .laid .card")!
            .getBoundingClientRect();
          return {
            gap: board.top - far.bottom,
            top: card.top - cell.top,
            bottom: cell.bottom - card.bottom,
          };
        });
        expect(bounds.gap).toBeGreaterThanOrEqual(-1);
        expect(bounds.top).toBeGreaterThanOrEqual(-1);
        expect(bounds.bottom).toBeGreaterThanOrEqual(-1);
        await host.screenshot({
          path: info.outputPath(
            `sevens-${width}-${full ? "full" : "normal"}.png`,
          ),
        });
        for (const card of await host.locator(".hand .paper").all()) {
          // Intersection ratios include subpixel clipping by the rack itself.
          // Also require a real eight-pixel viewport gutter below every card.
          await expect(card).toBeInViewport({ ratio: 0.99 });
          const box = (await card.boundingBox())!;
          expect(box.y + box.height).toBeLessThanOrEqual(height - 8);
        }

        if (full) {
          await host.evaluate(() => document.exitFullscreen());
          await expect(host.locator(".roomStage")).not.toHaveClass(/immersive/);
        }
      }
    }
  } finally {
    sockets.forEach((s) => s.close());
    await host.close();
    await peer.close();
    tcp.forEach((s) => s.destroy());
    await stop();
    start.sevens = previous;
  }
});
