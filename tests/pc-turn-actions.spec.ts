import { expect, test, type Locator, type Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { createApp } from "../server/app.ts";

const action = (p: Page, name: string | RegExp) =>
  p.getByRole("button", { name, exact: typeof name === "string" });

async function clickableOnScreen(el: Locator) {
  await expect(el).toBeInViewport({ ratio: 1 });
  expect(
    await el.evaluate((button) => {
      const box = button.getBoundingClientRect();
      const hit = document.elementFromPoint(
        box.x + box.width / 2,
        box.y + box.height / 2,
      );
      return hit === button || button.contains(hit);
    }),
  ).toBe(true);
}

for (const [width, height] of [
  [1280, 720],
  [1440, 900],
] as const) {
  test(`normal desktop ${width}×${height}: aligned room, first roll and next owned turn are visible`, async ({
    page,
    browser,
  }, info) => {
    await page.setViewportSize({ width, height });
    const peer = await browser.newPage({
      viewport: { width, height },
      reducedMotion: "reduce",
    });
    const invite = randomBytes(32).toString("base64url");
    const { app, server, stop } = createApp({
      dbPath: ":memory:",
      signupInviteCode: invite,
    });
    app.use(express.static("dist"));
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const address = server.address();
      if (!address || typeof address === "string")
        throw Error("fixture server");
      const url = "http://127.0.0.1:" + address.port;
      expect(
        (
          await page.request.post(url + "/api/register", {
            headers: { Origin: url },
            data: {
              username: "pc_turn_host",
              password: "desktop turn fixture password",
              inviteCode: invite,
            },
          })
        ).status(),
      ).toBe(201);
      await page.goto(url);
      await action(page, "요트 다이스 2–6인").click();
      const form = page.getByRole("dialog", { name: "요트 다이스" });
      await form.getByLabel("닉네임").fill("민트");
      await form
        .getByRole("button", { name: "방 만들기", exact: true })
        .click();
      await expect(page.locator(".roomStage")).toHaveAttribute(
        "data-phase",
        "waiting",
      );
      const header = await page.locator(".roomTitle").boundingBox(),
        desk = await page.locator(".waitingDesk").boundingBox();
      const identity = await page.locator(".roomIdentity").boundingBox();
      expect(header && desk && identity).toBeTruthy();
      expect(Math.abs(header!.x - desk!.x)).toBeLessThanOrEqual(1);
      expect(identity!.x - header!.x).toBeGreaterThanOrEqual(16);
      expect(identity!.x).toBeGreaterThanOrEqual(80);
      await page.screenshot({ path: info.outputPath(`waiting-${width}.png`) });
      await expect(page).toHaveURL(/[?&]room=[A-Z2-9]{6}/);
      await peer.goto(page.url());
      await peer.getByLabel("닉네임").fill("망고");
      await action(peer, "입장하기").click();
      await expect(peer.locator(".roomTitle h1")).toHaveText("요트 다이스");
      await action(page, "게임 시작").click();
      const roll = action(page, "주사위 굴리기");
      await clickableOnScreen(roll); // Before Playwright could scroll to the button.
      await expect(page.locator(".yachtPlayTray")).toBeVisible();
      await page.screenshot({
        path: info.outputPath(`first-roll-${width}.png`),
      });
      await roll.click();
      await action(page, /^자유 선택 [1-9].*점$/).click();
      await expect(peer.locator(".fieldTop .your")).toBeVisible();
      await page.evaluate(() =>
        scrollTo(0, document.documentElement.scrollHeight),
      );
      await action(peer, "주사위 굴리기").click();
      await action(peer, /^자유 선택 [1-9].*점$/).click();
      await clickableOnScreen(roll);
      await expect(page.locator(".fieldTop .your")).toHaveText("내 차례");
      await page.screenshot({
        path: info.outputPath(`next-roll-${width}.png`),
      });
    } finally {
      await peer.close();
      await stop();
    }
  });
}
