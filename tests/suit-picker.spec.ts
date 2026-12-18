import { memberName } from "./fixtures/nickname.ts";
import { chooseWaitingGame } from "./waiting-choice.ts";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Shed } from "../server/cards.ts";

const suit = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const picker = (page: Page) =>
  page.getByRole("group", { name: "다음에 낼 카드 무늬" });
const suites = ["클로버", "다이아몬드", "하트", "스페이드"];

function readable(choice: Locator) {
  return choice.evaluate((button) => {
    const measure = (target: Element) => {
      const rgb = (value: string) =>
        value
          .match(/[\d.]+/g)!
          .slice(0, 3)
          .map(Number);
      const linear = (value: number) =>
        value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      const luminance = (value: string) =>
        rgb(value)
          .map((c) => linear(c / 255))
          .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
      const a = luminance(getComputedStyle(button).backgroundColor);
      const b = luminance(getComputedStyle(target).color);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    };
    // Both the suit mark and its printed word sit directly on the solid chip.
    return {
      ratio: Math.min(
        measure(button.firstElementChild!),
        measure(button.lastElementChild!),
      ),
      height: button.getBoundingClientRect().height,
    };
  });
}
test("One Card: seven remains readable and authoritative for PC, touch, keyboard and reconnect", async ({
  page: a,
  browser,
}, info) => {
  await a.setViewportSize({ width: 1280, height: 720 });
  const original = start.one,
    originalEights = start.eights;
  start.one = (names) => {
    const g = new Shed(names, true);
    g.hands = [
      [6, 18],
      [16, 32, 40],
    ];
    g.discard = [4];
    g.suit = 0;
    return g;
  };
  start.eights = (names) => {
    const g = new Shed(names, false);
    g.hands = [
      [7, 9],
      [16, 28],
    ];
    g.discard = [4];
    g.suit = 0;
    return g;
  };
  const invite = randomBytes(32).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: invite,
  });
  const b = await browser.newPage({
    viewport: { width: 320, height: 765 },
    isMobile: true,
    hasTouch: true,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    if (!address || typeof address !== "object") throw Error("fixture server");
    const url = "http://127.0.0.1:" + address.port;
    expect(
      (
        await a.request.post(url + "/api/register", {
          headers: { Origin: url },
          data: {
            username: "suit_fixture",
            password: "browser fixture password",
            inviteCode: invite,
          },
        })
      ).status(),
    ).toBe(201);
    await a.goto(url);
    await suit(a, "원카드 2–6인").click();
    const details = a.getByRole("dialog", { name: "원카드" });
    await memberName(a, "민트");
    await details
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await expect(a.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
    await b.goto(a.url());
    await b.getByLabel("닉네임").fill("망고");
    await suit(b, "입장하기").click();
    await suit(a, "게임 시작").click();
    await suit(a, "♣7").focus();
    await a.keyboard.press("Enter");
    await expect(picker(a)).toBeVisible();
    await expect(suit(a, "클로버")).toBeFocused();
    await expect(picker(a)).toBeInViewport({ ratio: 1 });
    await expect(a.locator(".oneCircle .suitRouting span")).toHaveCount(0);
    await expect(picker(a).locator("..")).toHaveClass("suitAtDiscard");
    await a.screenshot({
      path: info.outputPath("one-suit-pc.png"),
      timeout: 20_000,
    });
    for (const name of suites) {
      const swatch = suit(a, name);
      await expect(swatch).toBeEnabled();
      for (const hover of [false, true]) {
        if (hover) await swatch.hover();
        const { ratio, height } = await readable(swatch);
        expect(ratio, name).toBeGreaterThanOrEqual(4.5);
        expect(height, name).toBeGreaterThanOrEqual(44);
      }
    }
    await expect(picker(b)).toHaveCount(0);
    await expect(b.locator(".fieldTop")).toContainText("다음 무늬 선택");
    await a.reload();
    await expect(picker(a)).toBeInViewport({ ratio: 1 });
    await expect(suit(a, "클로버")).toBeFocused();
    await suit(a, "다이아몬드").focus();
    await a.keyboard.press("Tab");
    await expect(suit(a, "하트")).toBeFocused();
    await a.keyboard.press("Enter");
    await expect(picker(a)).toHaveCount(0);
    await expect(b.locator(".fieldTop")).toContainText("현재 무늬 ♥");
    await expect(suit(b, "♦4")).toBeDisabled();
    await expect(suit(b, "♠2")).toBeDisabled();
    await suit(b, "♥7").tap();
    await expect(picker(b)).toBeVisible();
    for (const name of suites) {
      const tile = suit(b, name);
      await expect(tile).toBeInViewport();
      expect((await readable(tile)).ratio, name).toBeGreaterThanOrEqual(4.5);
    }
    expect(
      await b.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await picker(b).screenshot({
      path: info.outputPath("one-suit-phone.png"),
      timeout: 20_000,
    });
    await b.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
    await expect(suit(b, "다이아몬드")).toBeVisible();
    await suit(b, "다이아몬드").tap();
    await expect(a.locator(".fieldTop")).toContainText("현재 무늬 ♦");
    await expect(suit(a, "♦6")).toBeEnabled();
    await suit(a, "♦6").click();
    await expect(a.locator(".winner")).toContainText("민트 승리");

    // The very same control handles Crazy Eights without a turn or suit leak.
    await suit(a, "대기실로").click();
    await chooseWaitingGame(a, "eights");
    await suit(a, "게임 시작").click();
    await suit(a, "♣8").click();
    await expect(picker(a).getByRole("button")).toHaveCount(4);
    await expect(picker(b)).toHaveCount(0);
    await suit(a, "하트").click();
    await expect(b.locator(".switchEight .suitRouting")).toContainText("하트");
    await expect(suit(b, "♥3")).toBeEnabled();
    await expect(suit(b, "♦4")).toBeDisabled();
  } finally {
    start.one = original;
    start.eights = originalEights;
    await b.close();
    await stop();
  }
});
