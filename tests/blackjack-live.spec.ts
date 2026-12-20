import { memberName } from "./fixtures/nickname.ts";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Blackjack } from "../server/cards.ts";

const button = (p: Page, name: string | RegExp) =>
  p.getByRole("button", { name, exact: typeof name === "string" });
test("friends play Blackjack without a dealer; immediate bust, private hands, soft ace, reveal, smoke result and rules", async ({
  page: a,
  browser,
}, info) => {
  const original = start.blackjack;
  start.blackjack = (names) => {
    const g = new Blackjack(names);
    g.hands = [
      [9, 7],
      [8, 19],
      [0, 5],
    ];
    g.stock = [4, 8, 5];
    g.turn = 0;
    g.states = ["playing", "playing", "playing"];
    g.result = undefined;
    g.outcomes = undefined;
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
  const phone = {
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  };
  const b = await browser.newPage(phone),
    c = await browser.newPage(phone);
  try {
    const address = server.address();
    if (!address || typeof address !== "object")
      throw new Error("fixture server address");
    const url = "http://127.0.0.1:" + address.port;
    expect(
      (
        await a.request.post(url + "/api/register", {
          headers: { Origin: url },
          data: {
            username: "blackjack_fixture",
            password: "blackjack fixture password",
            inviteCode: invite,
          },
        })
      ).status(),
    ).toBe(201);
    const join = async (p: Page, name: string) => {
      await p.goto(a.url());
      await p.getByLabel("닉네임").fill(name);
      await button(p, "입장하기").click();
      await expect(p.locator(".roomTitle")).toBeVisible();
    };
    await a.goto(url);
    await button(a, "블랙잭 2–6인").click();
    await memberName(a, "민트");
    await a
      .getByRole("dialog")
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await expect(a.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
    await join(b, "망고");
    await join(c, "누리");
    await expect(c.locator('.waitingSeating [data-own="true"]')).toContainText(
      "누리",
    );
    await c.screenshot({ path: info.outputPath("waiting-390.png") });
    await button(a, "게임 시작").click();
    const both = [a, b, c];
    for (const p of both) {
      await expect(p.locator(".blackjackScene")).toBeVisible();
      await expect(p.locator(".play")).not.toContainText("딜러");
      await expect(p.locator(".tableSeats [data-rank]")).toHaveCount(0);
    }
    await button(a, "한 장 더").click(); // 18 + 6 -> bust; no extra press.
    await expect(a.locator(".blackjackScene")).toHaveAttribute(
      "data-bust",
      "true",
    );
    await expect(
      b.locator(".tableSeats .tableSeat").filter({ hasText: "민트" }),
    ).toContainText("버스트");
    await expect(b.locator(".tableSeats [data-rank]")).toHaveCount(0);
    await button(b, "그만 받기").tap();
    await expect(c.locator(".blackjackScore")).toContainText("17점");
    await button(c, "한 장 더").tap(); // A + 6 + 9 -> 16.
    await expect(c.locator(".blackjackScore")).toContainText("16점");
    await c.screenshot({ path: info.outputPath("game-390.png") });
    await button(c, "한 장 더").tap(); // 16 + 5 -> 21, automatically resolves.
    for (const p of both) {
      await expect(p.locator(".winner")).toContainText("누리 승리");
      await expect(p.locator(".tableSeats [data-rank]").first()).toBeVisible();
      await expect(p.locator(".outcomeDialog")).toHaveCSS(
        "background-color",
        "rgb(24, 43, 36)",
      );
    }
    const result = (p: Page) => p.getByRole("region", { name: "게임 결과" });
    const win = result(c).getByRole("heading", { name: "승리", exact: true });
    await expect(win).toBeVisible();
    await expect(win).toHaveCSS("font-family", /T5 Print KR/);
    for (const p of both)
      await expect(result(p).locator(".finishStatement")).toHaveText(
        "누리 승리 · 21점",
      );
    for (const p of [a, b])
      await expect(
        result(p).getByRole("heading", { name: "패배", exact: true }),
      ).toBeVisible();
    await c
      .locator(".winner")
      .screenshot({ path: info.outputPath("result-390.png") });
    await button(c, "결과 닫기").click();
    await button(c, /게임 방법|룰북/).click();
    const book = c.getByRole("dialog", { name: "블랙잭" });
    await expect(book).toBeVisible();
    await expect(book).toHaveCSS("background-color", "rgb(36, 44, 40)");
    await expect(
      book.getByRole("heading", { name: "블랙잭", exact: true }),
    ).toHaveCSS("font-family", /T5 Print KR/);
    expect(await c.evaluate(() => document.documentElement.scrollWidth)).toBe(
      390,
    );
    await c.screenshot({ path: info.outputPath("rulebook-390.png") });
  } finally {
    start.blackjack = original;
    await Promise.all([b.close(), c.close()]);
    await stop();
  }
});
