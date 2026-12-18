import { memberName } from "./fixtures/nickname.ts";
import { expect, test, type Locator, type Page } from "@playwright/test";
import express from "express";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { createApp } from "../server/app.ts";

const button = (p: Page, name: string | RegExp) =>
  p.getByRole("button", { name, exact: typeof name === "string" });

async function checkRoll(roll: Locator, mode: "fixed" | "sticky") {
  await expect(roll).toHaveCount(1);
  await expect(roll).toBeInViewport({ ratio: 1, timeout: 15_000 });
  await expect(roll.locator("..").locator("..")).toHaveCSS("position", mode);
  const usable = await roll.evaluate((node) => {
    const buttonRect = node.getBoundingClientRect();
    const clickTarget = document.elementFromPoint(
      buttonRect.left + buttonRect.width / 2,
      buttonRect.top + buttonRect.height / 2,
    );
    if (!clickTarget || !node.contains(clickTarget)) return false;
    return !Array.from(
      node.closest(".felt")!.querySelectorAll(".yachtDieControl"),
    ).some((die) => {
      const r = die.getBoundingClientRect();
      return (
        buttonRect.left < r.right &&
        buttonRect.right > r.left &&
        buttonRect.top < r.bottom &&
        buttonRect.bottom > r.top
      );
    });
  });
  expect(usable).toBe(true);
}

test("Yacht's original single roll button is visible before scroll at desktop sizes and remains reachable on the next turn", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const inviteCode = randomBytes(32).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: inviteCode,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("fixture server");
  const origin = "http://127.0.0.1:" + addr.port;
  const sizes = [
    { width: 1280, height: 720 },
    { width: 1440, height: 900 },
  ];
  const host = await browser.newPage({
    viewport: sizes[0],
    reducedMotion: "reduce",
  });
  const friend = await browser.newPage({
    viewport: sizes[0],
    reducedMotion: "reduce",
  });
  try {
    const signup = await host.request.post(origin + "/api/register", {
      headers: { Origin: origin },
      data: {
        username: "yacht_viewport_host",
        password: "local yacht viewport fixture",
        inviteCode,
      },
    });
    expect(signup.status()).toBe(201);
    await host.goto(origin);
    await button(host, "요트 다이스 2–6인").click();
    await memberName(host, "솔");
    await button(host, "방 만들기").click();
    await expect(host.locator(".roomStage[data-phase=waiting]")).toBeVisible();
    await friend.goto(host.url());
    await friend.getByRole("dialog").getByLabel("닉네임").fill("별");
    await button(friend, "입장하기").click();
    await button(host, "게임 시작").click();

    const roll = button(host, "주사위 굴리기");
    for (const size of sizes) {
      await host.setViewportSize(size);
      await checkRoll(roll, "sticky");
      expect(await host.evaluate(() => window.scrollY)).toBe(0);
    }
    await host.setViewportSize(sizes[0]);
    await host.locator(".felt").focus();
    await host.keyboard.press("Tab");
    await expect(roll).toBeFocused();
    await host.keyboard.press("Enter");
    const dice = host.locator(".yachtDieControl");
    await expect(host.locator(".diceCourt")).toHaveAttribute(
      "data-dice-renderer",
      "flat",
    );
    await expect(host.locator(".diceCourt canvas")).toHaveCount(0);
    await expect(dice.nth(0).locator(".flatDie")).toBeVisible();
    await dice.nth(0).click();
    await expect(dice.nth(0)).toHaveAttribute("aria-pressed", "true");
    await dice.nth(1).click();
    await expect(dice.nth(1)).toHaveAttribute("aria-pressed", "true");
    await dice.nth(0).click();
    await expect(dice.nth(0)).toHaveAttribute("aria-pressed", "false");
    const keptValue = await dice
      .nth(1)
      .locator("[data-result-face]")
      .getAttribute("data-result-face");
    await button(host, "다시 굴리기").click();
    await expect(host.locator(".tableBrief")).toContainText("1회 남음");
    await expect(dice.nth(1).locator("[data-result-face]")).toHaveAttribute(
      "data-result-face",
      keptValue!,
    );
    await expect(dice.nth(1)).toHaveAttribute("aria-pressed", "true");
    await button(host, /^자유 선택 [1-9].*점$/).click();
    await expect(friend.locator(".fieldTop .your")).toBeVisible();
    await host.evaluate(() =>
      scrollTo(0, document.documentElement.scrollHeight),
    );
    await button(friend, "주사위 굴리기").click();
    await button(friend, /^자유 선택 [1-9].*점$/).click();
    for (const size of sizes) {
      await host.setViewportSize(size);
      await checkRoll(roll, "sticky");
    }
    await host.evaluate(() => scrollTo(0, 0));
    await host.setViewportSize({ width: 390, height: 844 });
    await checkRoll(roll, "fixed");
  } finally {
    await host.close();
    await friend.close();
    await stop();
  }
});
