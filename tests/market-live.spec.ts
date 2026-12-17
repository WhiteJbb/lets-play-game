import express from "express";
import { test, expect } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Market } from "../server/market.ts";
import { MARKET_ROUNDS } from "../shared/market.ts";

test("live property turn from roll through acquisition and rent, then reconnect", async ({
  page,
  browser,
}, info) => {
  const old = start.market;
  start.market = (names) => {
    const market = new Market(names, () => 1);
    market.titles[4] = { owner: 0, tier: 1 };
    market.titles[7] = { owner: 1, tier: 2 };
    market.titles[9] = { owner: 0, tier: 3 };
    return market;
  };
  const invite = randomBytes(32).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: invite,
  });
  app.use(express.static("dist"));
  const b = await browser.newPage({
    viewport: { width: 320, height: 770 },
    isMobile: true,
    hasTouch: true,
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const a = server.address();
    if (!a || typeof a === "string") throw Error("fixture server");
    const url = "http://127.0.0.1:" + a.port;
    const reg = await page.request.post(url + "/api/register", {
      headers: { Origin: url },
      data: {
        username: "market_fixture",
        password: "local game fixture phrase",
        inviteCode: invite,
      },
    });
    expect(reg.status()).toBe(201);
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.goto(url);
    await page
      .getByRole("button", { name: "골목 상권 2–5인", exact: true })
      .click();
    const dialog = page.getByRole("dialog", { name: "골목 상권" });
    await dialog.getByLabel("닉네임").fill("민트");
    await dialog
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await expect(page.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
    await b.goto(page.url());
    await b.getByLabel("닉네임").fill("망고");
    await b.getByRole("button", { name: "입장하기", exact: true }).tap();
    await expect(b.locator(".roomTitle")).toBeVisible();
    await page.getByRole("button", { name: "게임 시작", exact: true }).click();
    const roll = (p: typeof page) =>
      p.getByRole("button", { name: "주사위 굴리기", exact: true });
    await expect(b.locator(".marketTile")).toHaveCount(16);
    await expect(b.locator(".marketParcelArt")).toHaveCount(16);
    for (const [i, stage] of [
      [4, "가판대"],
      [7, "상점"],
      [9, "랜드마크"],
    ] as const)
      await expect(b.locator(`[data-market-tile="${i}"]`)).toContainText(stage);
    await expect(b.locator(".marketClockwise")).toContainText("시계 방향");
    await expect(roll(b)).toHaveCount(0);
    await roll(page).click();
    await expect(page.locator(".marketTile[data-landed=true]")).toHaveAttribute(
      "data-market-tile",
      "1",
    );
    await page
      .locator(".marketGame")
      .screenshot({ path: info.outputPath("market-buy-desktop.png") });
    await page
      .getByRole("button", { name: "매입 · 52칩", exact: true })
      .click();
    await expect(b.locator('[data-market-tile="1"]')).toHaveAttribute(
      "data-owner",
      "0",
    );
    await expect(b.locator('[data-market-tile="1"]')).toHaveAttribute(
      "data-building",
      "0",
    );
    await b.reload();
    await roll(b).tap();
    await expect(b.locator(".fieldTop")).toContainText("9칩 지급");
    await expect(b.locator(".marketLedger")).toContainText("257칩");
    await expect(b.locator(".marketLedger")).toContainText("291칩");
    expect(
      await b.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await b
      .locator(".marketGame")
      .screenshot({ path: info.outputPath("market-rent-mobile.png") });
    await b.getByRole("button", { name: "턴 넘기기", exact: true }).tap();
    await expect(roll(page)).toBeVisible();
    for (let round = 2; round <= MARKET_ROUNDS; round++) {
      for (const view of [page, b]) {
        await expect(view.locator(".marketDeskHeader")).toContainText(
          `${round} / ${MARKET_ROUNDS} 라운드`,
        );
        await roll(view).click();
        await view
          .getByRole("button", { name: "턴 넘기기", exact: true })
          .click();
      }
    }
    await expect(page.getByRole("region", { name: "게임 결과" })).toBeVisible();
    await expect(b.getByRole("region", { name: "게임 결과" })).toBeVisible();
    const scores = await page
      .getByRole("list", { name: "참가자 최종 기록" })
      .locator(".finishScore")
      .allTextContents();
    expect(scores).toHaveLength(2);
    expect(
      await b
        .getByRole("list", { name: "참가자 최종 기록" })
        .locator(".finishScore")
        .allTextContents(),
    ).toEqual(scores);
    for (const view of [page, b])
      await view.getByRole("region", { name: "게임 결과" }).screenshot({
        path: info.outputPath(
          `market-finish-${view === page ? "1440" : "320"}.png`,
        ),
      });
  } finally {
    start.market = old;
    await b.close();
    await stop();
  }
});
