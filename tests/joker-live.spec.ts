import { expect, test } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Shed } from "../server/cards.ts";
import { COLOR_JOKER, MONO_JOKER } from "../shared/games.ts";
test("live joker move: hidden opponent hand, distinct faces, unanswerable stacked color attack", async ({
  page,
  browser,
}, info) => {
  const original = start.one;
  start.one = (names) => {
    const g = new Shed(names, true);
    g.hands = [
      [MONO_JOKER, 39, 25],
      [COLOR_JOKER, 1, 27],
    ];
    g.stock = Array.from({ length: 32 }, (_, i) => i + 12).filter(
      (c) => ![25, 27, 39].includes(c),
    );
    g.discard = [4];
    g.suit = 0;
    return g;
  };
  const invite = randomBytes(32).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: invite,
  });
  app.use(express.static("dist"));
  const phone = await browser.newPage({
    viewport: { width: 320, height: 765 },
    isMobile: true,
    hasTouch: true,
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw Error("fixture server");
    const url = "http://127.0.0.1:" + address.port;
    const signup = await page.request.post(url + "/api/register", {
      headers: { Origin: url },
      data: {
        username: "joker_host",
        password: "local browser passphrase",
        inviteCode: invite,
      },
    });
    expect(signup.status()).toBe(201);
    await page.goto(url + "/");
    await page
      .getByRole("button", { name: "원카드 2–6인", exact: true })
      .click();
    await page.getByRole("dialog").getByLabel("닉네임").fill("민트");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await expect(page.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
    await phone.goto(page.url());
    await phone.getByLabel("닉네임").fill("망고");
    await phone.getByRole("button", { name: "입장하기", exact: true }).click();
    await expect(phone.locator(".roomTitle")).toBeVisible();
    await page.getByRole("button", { name: "게임 시작", exact: true }).click();
    await expect(page.locator(".hand [data-joker=mono]")).toBeVisible();
    await expect(phone.locator(".hand [data-joker=color]")).toBeVisible();
    for (const p of [page, phone])
      await expect(p.locator(".tableSeats [data-joker]")).toHaveCount(0);
    await page.getByRole("button", { name: "흑백 조커", exact: true }).click();
    await expect(
      phone.locator(".stationsDiscard [data-joker=mono]"),
    ).toBeVisible();
    const color = phone.getByRole("button", { name: "컬러 조커", exact: true });
    await expect(color).toBeEnabled();
    await phone
      .locator(".play")
      .screenshot({ path: info.outputPath("mono-color-choice-320.png") });
    await color.tap();
    await expect(
      page.locator(".stationsDiscard [data-joker=color]"),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "♠A", exact: true }),
    ).toBeDisabled();
    await expect(page.locator(".fieldTop strong")).toContainText("19장");
    await page
      .getByRole("button", { name: "공격 받기 · 19장", exact: true })
      .click();
    await expect(page.locator(".hand .paper")).toHaveCount(21);
  } finally {
    start.one = original;
    await phone.close();
    await stop();
  }
});
