import { memberName } from "./fixtures/nickname.ts";
import { test, expect, type Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { createApp } from "../server/app.ts";
import { chooseWaitingGame } from "./waiting-choice.ts";

const pick = (p: Page) =>
  p.getByRole("button", { name: "게임 변경", exact: true });
const panel = (p: Page) => p.getByRole("dialog", { name: "게임 고르기" });
const table = (p: Page) => p.locator(".waitingRoundTable");

test("the waiting table handles real 2/4/6 seats, picture picker and guest/mobile access", async ({
  page,
  browser,
}, info) => {
  const code = randomBytes(29).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: code,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error("waiting fixture server");
  const origin = `http://127.0.0.1:${addr.port}`;
  const guests: Page[] = [];
  const browserErrors: string[] = [];
  page.on("pageerror", (e) => browserErrors.push(e.message));
  async function join(name: string, phone = false) {
    const p = await browser.newPage(
      phone
        ? {
            viewport: { width: 390, height: 844 },
            isMobile: true,
            hasTouch: true,
          }
        : { viewport: { width: 1280, height: 720 } },
    );
    guests.push(p);
    p.on("pageerror", (e) => browserErrors.push(e.message));
    await p.goto(page.url());
    await p.getByLabel("닉네임").fill(name);
    await p.getByRole("button", { name: "입장하기", exact: true }).click();
    await expect(table(p)).toBeVisible();
    return p;
  }
  async function verify(n: number, width: number, height: number) {
    await page.setViewportSize({ width, height });
    await expect(table(page)).toHaveAttribute("data-waiting-table", String(n));
    await expect(table(page).locator("[data-waiting-seat]")).toHaveCount(n);
    await expect(pick(page)).toBeInViewport({ ratio: 1 });
    await expect(
      page.getByRole("button", { name: "게임 시작", exact: true }),
    ).toBeInViewport({ ratio: 1 });
    const m = await page.evaluate(() => {
      const body = document.documentElement;
      const bottom = document
        .querySelector(".waitingControls")!
        .getBoundingClientRect().bottom;
      const cover = document
        .querySelector(".waitingPackage")!
        .getBoundingClientRect();
      const seats = [...document.querySelectorAll(".waitingSeat")].map((s) =>
        s.getBoundingClientRect(),
      );
      return {
        bottom,
        scroll: body.scrollWidth,
        overlaps: seats.filter(
          (s) =>
            s.right > cover.left &&
            s.left < cover.right &&
            s.bottom > cover.top &&
            s.top < cover.bottom,
        ).length,
      };
    });
    expect(m.scroll).toBeLessThanOrEqual(width);
    expect(m.bottom).toBeLessThanOrEqual(height);
    expect(m.overlaps).toBe(0);
  }
  try {
    await page.setViewportSize({ width: 1280, height: 720 });
    const signup = await page.request.post(origin + "/api/register", {
      headers: { Origin: origin },
      data: {
        username: "wait_fixture",
        password: "local waiting fixture passphrase",
        inviteCode: code,
      },
    });
    expect(signup.status()).toBe(201);
    await page.goto(origin);
    await page.getByRole("button", { name: /^원카드 2/ }).click();
    await memberName(page, "모카");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await expect(table(page)).toHaveAttribute("data-waiting-table", "6");
    await expect(
      page.getByRole("button", { name: "친구 초대", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "빈 자리 6 · 친구 초대" }),
    ).toBeInViewport({ ratio: 1 });

    await pick(page).click();
    await expect(panel(page)).toBeVisible();
    await expect(panel(page).locator('button[data-game="one"]')).toBeDisabled();
    await expect(
      panel(page).locator('button[data-game="chess"]'),
    ).toBeEnabled();
    await expect(
      panel(page).locator("img[data-ready=true]").first(),
    ).toBeVisible();
    await page.screenshot({
      path: info.outputPath("waiting-gallery-1280.png"),
    });
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    await expect(pick(page)).toBeFocused();

    await chooseWaitingGame(page, "chess");
    await expect(page.getByRole("heading", { name: "체스" })).toBeVisible();
    const phone = await join("유자", true);
    await expect(pick(phone)).toHaveCount(0);
    await expect(table(phone).locator('[data-own="true"]')).toContainText(
      "유자",
    );
    await expect(
      phone.getByRole("button", { name: /빈 자리 .*친구 초대/ }),
    ).toHaveCount(0);
    await verify(2, 1280, 720);
    await page.screenshot({ path: info.outputPath("waiting-2-1280.png") });

    await chooseWaitingGame(page, "hearts");
    await join("보름");
    await join("누리");
    await expect(table(page).locator(".waitingSeatEmpty")).toHaveCount(0);
    await verify(4, 1440, 900);
    await page.screenshot({ path: info.outputPath("waiting-4-1440.png") });
    await pick(page).click();
    const unavailable = panel(page).locator('button[data-game="chess"]');
    await expect(unavailable).toBeDisabled();
    await expect(unavailable).toContainText("2명까지만 플레이할 수 있어요");
    await panel(page).getByRole("button", { name: "게임 선택 닫기" }).click();

    await chooseWaitingGame(page, "one");
    await join("진주");
    await join("라떼");
    await expect(table(page).locator(".waitingSeatEmpty")).toHaveCount(0);
    await verify(6, 1280, 720);
    await page.screenshot({ path: info.outputPath("waiting-6-1280.png") });
    await verify(6, 1440, 900);
    await page.screenshot({ path: info.outputPath("waiting-6-1440.png") });
    await expect(table(phone).locator("[data-waiting-seat]")).toHaveCount(6);
    expect(
      await phone.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
    await phone.screenshot({ path: info.outputPath("waiting-6-390.png") });
    await page.getByRole("button", { name: "게임 시작", exact: true }).click();
    await expect(page.locator(".play")).toBeVisible();
    await expect(pick(page)).toHaveCount(0);
    expect(browserErrors).toEqual([]);
  } finally {
    await Promise.allSettled(guests.map((p) => p.close()));
    await stop();
  }
});
