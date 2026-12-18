import { test, expect } from "@playwright/test";
import express from "express";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Shed } from "../server/cards.ts";
import { Stud } from "../server/stud.ts";
import { memberName } from "./fixtures/nickname.ts";

test("six real seats: long One Card suit selection and seventh-street Stud controls fit", async ({
  browser,
}, info) => {
  test.setTimeout(120000);
  const oldOne = start.one,
    oldStud = start.stud;
  start.one = (names) => {
    const g = new Shed(names, true);
    g.hands = [
      [0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18],
      ...Array.from({ length: 5 }, (_, i) =>
        Array.from({ length: 6 }, (_, j) => 19 + i * 6 + j),
      ),
    ];
    g.discard = [50];
    g.suit = 0;
    g.turn = 0;
    return g;
  };
  start.stud = (names) => {
    const g = new Stud(names);
    g.hands = names.map((_, i) =>
      Array.from({ length: 7 }, (_, j) => i * 7 + j),
    );
    g.street = 7;
    g.pending = new Set([0, 1, 2, 3, 4, 5]);
    g.turn = 0;
    g.paid = names.map(() => 0);
    g.chips = names.map(() => 40);
    return g;
  };
  const invite = randomBytes(32).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: invite,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error("fixture server");
  const origin = "http://127.0.0.1:" + addr.port;
  const host = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    screen: { width: 1920, height: 1080 },
    reducedMotion: "reduce",
  });
  const peer = await browser.newPage({
    viewport: { width: 1152, height: 768 },
    reducedMotion: "reduce",
  });
  const sockets: Socket[] = [];
  try {
    expect(
      (
        await host.request.post(origin + "/api/register", {
          headers: { Origin: origin },
          data: {
            username: "card_viewport",
            password: "test viewport password",
            inviteCode: invite,
          },
        })
      ).status(),
    ).toBe(201);
    for (const game of ["one", "stud"] as const) {
      await host.goto(origin);
      await host
        .getByRole("button", {
          name: game === "one" ? "원카드 2–6인" : "세븐 카드 스터드 2–6인",
          exact: true,
        })
        .click();
      await memberName(host, "민트");
      await host
        .getByRole("dialog")
        .getByRole("button", { name: "방 만들기", exact: true })
        .click();
      await expect(host.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
      const code = (await host.locator(".copy b").textContent())!.trim();
      await peer.goto(origin + "/?room=" + code);
      await peer.getByLabel("닉네임", { exact: true }).fill("망고");
      await peer.getByRole("button", { name: "입장하기", exact: true }).click();
      for (let i = 2; i < 6; i++) {
        const socket = io(origin, {
          transports: ["websocket"],
          forceNew: true,
          extraHeaders: { Origin: origin },
        });
        sockets.push(socket);
        const reply = await socket
          .timeout(5000)
          .emitWithAck("request", {
            kind: "join",
            code,
            name: ["", "", "누리", "모카", "여울", "유자"][i],
          });
        expect(reply.error).toBeUndefined();
      }
      await host
        .getByRole("button", { name: "게임 시작", exact: true })
        .click();
      await expect(host.locator(".tableSeat")).toHaveCount(5);
      await host.screenshot({
        path: info.outputPath(`${game}-normal-host.png`),
      });
      await peer.screenshot({
        path: info.outputPath(`${game}-normal-peer.png`),
      });
      const control =
        game === "one"
          ? host.getByRole("button", { name: "♣7", exact: true })
          : host.locator(".dock button:enabled").first();
      await expect(control).toBeInViewport({ ratio: 0.99 });
      if (game === "one") {
        await control.click();
        const choices = host.getByRole("group", {
          name: "다음에 낼 카드 무늬",
        });
        await expect(choices).toBeInViewport({ ratio: 1 });
        await host.screenshot({ path: info.outputPath("one-normal-suit.png") });
        await host.setViewportSize({ width: 1920, height: 1080 });
        await host
          .getByRole("button", { name: "전체 화면", exact: true })
          .click();
        await expect(choices).toBeInViewport({ ratio: 1 });
        await host.screenshot({
          path: info.outputPath("one-full-suit-long-hand.png"),
        });
        await host.getByRole("button", { name: "하트", exact: true }).click();
        await expect(peer.locator(".fieldTop")).toContainText("현재 무늬 ♥");
      } else {
        await host.setViewportSize({ width: 1744, height: 1350 });
        await host
          .getByRole("button", { name: "전체 화면", exact: true })
          .click();
        for (const b of await host.locator(".dock button:enabled").all())
          await expect(b).toBeInViewport({ ratio: 1 });
        await host.screenshot({
          path: info.outputPath("stud-full-seventh-street.png"),
        });
        await host.locator(".dock button:enabled").first().click();
      }
      await host.evaluate(() =>
        document.fullscreenElement ? document.exitFullscreen() : undefined,
      );
      sockets.splice(0).forEach((s) => s.close());
      for (const p of [peer, host]) {
        await p.getByRole("button", { name: "나가기", exact: true }).click();
        const confirm = p.locator(".confirmCommit");
        if (await confirm.count()) await confirm.click();
      }
      await peer.goto("about:blank");
      await host.goto("about:blank");
      await host.setViewportSize({ width: 1280, height: 720 });
    }
  } finally {
    sockets.forEach((s) => s.close());
    await host.close();
    await peer.close();
    start.one = oldOne;
    start.stud = oldStud;
    server.closeAllConnections();
    await stop();
  }
});
