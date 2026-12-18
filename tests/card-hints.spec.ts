import { memberName } from "./fixtures/nickname.ts";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { createApp } from "../server/app.ts";
import { Shed } from "../server/cards.ts";
import { start } from "../server/engine.ts";
import { cardNotAllowed } from "../shared/card-hints.ts";

const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const own = (p: Page, name: string) =>
  p.locator(".hand").getByRole("button", { name, exact: true });

test("host switches off real card aids without losing legal play, authority or reconnect state", async ({
  page: host,
  browser,
}, info) => {
  const code = randomBytes(32).toString("base64url");
  const launch = start.one;
  start.one = (names) => {
    const g = new Shed(names, true);
    g.hands = [
      [6, 15],
      [16, 29],
    ];
    g.discard = [4];
    g.suit = 0;
    g.stock = [0, 3, 5, 7, 8, 9, 11];
    return g;
  };
  const guest = await browser.newPage({
    viewport: { width: 320, height: 750 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: "reduce",
  });
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: code,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const addr = server.address();
    if (!addr || typeof addr !== "object") throw Error("fixture server");
    const url = "http://127.0.0.1:" + addr.port;
    expect(
      (
        await host.request.post(url + "/api/register", {
          headers: { Origin: url },
          data: {
            username: "hint_host",
            password: "hint fixture password",
            inviteCode: code,
          },
        })
      ).status(),
    ).toBe(201);
    await host.goto(url);
    await button(host, "원카드 2–6인").click();
    const details = host.getByRole("dialog", { name: "원카드" });
    await memberName(host, "민트");
    await details
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    const switcher = host.getByRole("switch", { name: "카드 힌트" });
    await expect(switcher).toHaveAttribute("aria-checked", "true");
    await guest.goto(host.url());
    await guest.getByLabel("닉네임").fill("망고");
    await button(guest, "입장하기").tap();
    await expect(guest.getByRole("switch", { name: "카드 힌트" })).toHaveCount(
      0,
    );

    await button(host, "게임 시작").click();
    await expect(own(host, "♣7")).toBeEnabled();
    await expect(own(host, "♦3")).toBeDisabled();
    await expect(own(host, "♦3")).toHaveClass(/dim/);
    await switcher.click();
    await expect(switcher).toHaveAttribute("aria-checked", "false");
    await expect(own(host, "♣7")).toBeEnabled();
    await expect(own(host, "♦3")).toBeEnabled();
    await expect(own(host, "♣7").locator(".card")).toHaveCSS(
      "outline-style",
      "none",
    );
    await expect(own(host, "♦3").locator(".card")).toHaveCSS(
      "outline-style",
      "none",
    );
    await expect(guest.locator(".handCaption")).toContainText("힌트 꺼짐");
    await expect(own(guest, "♦4")).toBeDisabled();

    const rev = await host.locator("main.room").getAttribute("data-revision");
    expect(rev).not.toBeNull();
    await own(host, "♦3").click();
    await expect(host.locator(".hand").getByRole("alert")).toHaveText(
      cardNotAllowed,
    );
    await expect(host.locator("main.room")).toHaveAttribute(
      "data-revision",
      rev!,
    );
    await expect(host.locator(".hand .paper")).toHaveCount(2);
    await own(host, "♣7").click();
    await expect(host.locator(".hand").getByRole("alert")).toHaveCount(0);
    await expect(host.locator(".suitPicker")).toBeVisible();
    await expect(own(host, "♦3")).toBeDisabled();
    await host
      .locator(".suitPicker")
      .getByRole("button", { name: /다이아/ })
      .click();

    await expect(own(guest, "♦4")).toBeEnabled();
    await expect(own(guest, "♥4")).toBeEnabled();
    await guest.reload();
    await expect(own(guest, "♦4")).toBeEnabled();
    await expect(guest.locator(".handCaption")).toContainText("힌트 꺼짐");
    await expect(guest.getByRole("switch", { name: "카드 힌트" })).toHaveCount(
      0,
    );
    await own(guest, "♥4").tap();
    await expect(guest.locator(".hand").getByRole("alert")).toHaveText(
      cardNotAllowed,
    );
    await expect(guest.locator(".hand .paper")).toHaveCount(2);
    await guest
      .locator(".hand")
      .screenshot({ path: info.outputPath("guest-card-hints-off-320.png") });
    await own(guest, "♦4").tap();

    await host.reload();
    await expect(switcher).toHaveAttribute("aria-checked", "false");
    await own(host, "♦3").click();
    await expect(host.getByRole("region", { name: "게임 결과" })).toBeVisible();
    await button(host, "다시 하기").click();
    await expect(switcher).toHaveAttribute("aria-checked", "false");
    await expect(own(host, "♦3")).toBeEnabled();
    await switcher.click();
    await expect(switcher).toHaveAttribute("aria-checked", "true");
    await expect(own(host, "♦3")).toBeDisabled();
    await expect(guest.locator(".handCaption")).not.toContainText("힌트 꺼짐");
    expect(
      await guest.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(320);
  } finally {
    start.one = launch;
    await guest.close();
    await stop();
  }
});
