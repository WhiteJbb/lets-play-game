import { expect, test, type Locator } from "@playwright/test";
import express from "express";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Yut } from "../server/yut.ts";

async function onScreen(loc: Locator) {
  await expect(loc).toBeInViewport({ ratio: 1, timeout: 15000 });
  expect(
    await loc.evaluate((node) => {
      const r = node.getBoundingClientRect();
      const hit = document.elementFromPoint(
        r.x + r.width / 2,
        r.y + r.height / 2,
      );
      return !!hit && node.contains(hit);
    }),
  ).toBe(true);
}

test("Yut shows exactly one stack count and makes overshoot finish clickable at 1280×720 and 1440×900", async ({
  browser,
}, info) => {
  test.setTimeout(120_000);
  const original = start.yut;
  start.yut = (names) => {
    const game = new Yut(names);
    game.positions = [
      [17, 17, 18, 0],
      [20, 20, 20, 20],
    ];
    game.bank = [1, 4];
    game.rolling = false;
    return game;
  };
  const inviteCode = randomBytes(32).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: inviteCode,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Yut fixture server");
  const origin = "http://127.0.0.1:" + address.port;
  const host = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    reducedMotion: "reduce",
  });
  const peer = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  try {
    const sign = await host.request.post(origin + "/api/register", {
      headers: { Origin: origin },
      data: {
        username: "yut_gate_host",
        password: "local yut gate fixture pass",
        inviteCode,
      },
    });
    expect(sign.status()).toBe(201);
    await host.goto(origin);
    await host
      .getByRole("button", { name: "윷놀이 2인 / 4인", exact: true })
      .click();
    await host.getByRole("dialog").getByLabel("닉네임").fill("솔");
    await host.getByRole("button", { name: "방 만들기", exact: true }).click();
    await expect(host.locator(".roomStage[data-phase=waiting]")).toBeVisible();
    await peer.goto(host.url());
    await peer.getByRole("dialog").getByLabel("닉네임").fill("달");
    await peer.getByRole("button", { name: "입장하기", exact: true }).click();
    await host.getByRole("button", { name: "게임 시작", exact: true }).click();
    const pawn = (page: typeof host, n: number) =>
      page.locator(`.yutNode[data-motion-square=yut${n}]`);
    const gate = host.locator(".yutFinish");
    await expect(pawn(host, 17).locator(".yutStackCount")).toHaveText(["2"]);
    await expect(pawn(host, 18).locator(".yutStackCount")).toHaveCount(0);
    await expect(pawn(peer, 20).locator(".yutStackCount")).toHaveText(["4"]);
    await expect(peer.locator(".yutNode:not(:disabled)")).toHaveCount(0);
    await expect(peer.locator(".yutFinish")).toBeDisabled();
    await expect(gate).toBeDisabled();
    await pawn(host, 17).focus();
    await host.keyboard.press("Enter");
    await expect(pawn(host, 18)).toBeFocused();
    await host.keyboard.press("Enter");
    await expect(pawn(host, 18).locator(".yutStackCount")).toHaveText(["3"]);
    await expect(pawn(peer, 18).locator(".yutStackCount")).toHaveText(["3"]);
    await expect(pawn(host, 17).locator(".yutStackCount")).toHaveCount(0);

    await pawn(host, 18).focus();
    await host.keyboard.press("Enter");
    await expect(gate).toHaveAccessibleName(/도착 칸.*윷.*4칸.*말 3개 완주/);
    await expect(host.locator(".yutFinish")).toHaveCount(1);
    for (const viewport of [
      { width: 1280, height: 720 },
      { width: 1440, height: 900 },
    ]) {
      await host.setViewportSize(viewport);
      await onScreen(gate);
    }
    await host.screenshot({
      path: info.outputPath("yut-gate-1440.png"),
      timeout: 25000,
    });
    await host.setViewportSize({ width: 1280, height: 720 });
    await expect(gate).toBeFocused();
    await host.keyboard.press("Enter");
    for (const page of [host, peer]) {
      await expect(page.locator(".homeBlue")).toContainText("3/4 완주");
      await expect(pawn(page, 18).locator(".yutStackCount")).toHaveCount(0);
      await expect(page.locator(".yutFinish")).toBeDisabled();
    }
    await peer.screenshot({
      path: info.outputPath("yut-complete-1440.png"),
      timeout: 25000,
    });
  } finally {
    start.yut = original;
    await host.close();
    await peer.close();
    await stop();
  }
});
