import { memberName } from "./fixtures/nickname.ts";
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

test("Yut shows exactly one stack count and makes overshoot finish clickable at three PC sizes", async ({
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
    await memberName(host, "솔");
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
    await expect(pawn(host, 17)).toHaveAccessibleName(/청팀 말 2개/);
    const geometry = async () => {
      for (const [square, count] of [
        [17, 2],
        [18, 1],
        [20, 4],
      ]) {
        const node = pawn(host, square);
        const stack = node.locator(".yutToken");
        await expect(stack).toHaveAttribute("data-layers", String(count));
        await expect(stack.locator(".yutStackLayer")).toHaveCount(count - 1);
        const fit = await stack.evaluate((token) => {
          const rect = (el: Element) => el.getBoundingClientRect();
          const boundary = rect(token.closest("button")!);
          const face = rect(token.querySelector("b")!);
          const engraving = token.querySelector(".yutStackCount");
          const boxes = [
            face,
            ...Array.from(token.querySelectorAll(".yutStackLayer"), rect),
          ];
          const layersFit = boxes.every(
            (box) =>
              box.left >= boundary.left &&
              box.right <= boundary.right &&
              box.top >= boundary.top &&
              box.bottom <= boundary.bottom,
          );
          const glyph = engraving ? rect(engraving) : undefined;
          return {
            inside:
              !glyph ||
              (glyph.left >= face.left &&
                glyph.right <= face.right &&
                glyph.top >= face.top &&
                glyph.bottom <= face.bottom),
            layersFit,
          };
        });
        expect(fit).toEqual({ inside: true, layersFit: true });
      }
    };
    for (const [width, height] of [
      [1280, 720],
      [1440, 900],
      [1920, 1080],
    ]) {
      await host.setViewportSize({ width, height });
      await geometry();
      await host
        .getByRole("button", { name: "전체 화면", exact: true })
        .click();
      await expect(host.locator(".roomStage")).toHaveAttribute(
        "data-fullscreen",
        "native",
      );
      await geometry();
      if (width === 1440)
        await host.screenshot({
          path: info.outputPath("yut-physical-stacks-1440.png"),
        });
      await host
        .getByRole("button", { name: "전체 화면 종료", exact: true })
        .click();
    }
    await host.setViewportSize({ width: 1280, height: 720 });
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
