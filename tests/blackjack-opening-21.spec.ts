import { memberName } from "./fixtures/nickname.ts";
import { expect, test } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import express from "express";
import { createApp } from "../server/app.ts";
import { Blackjack } from "../server/cards.ts";
import { start } from "../server/engine.ts";
import type { AccountResponse } from "../shared/account.ts";

test("opening 21 does not end a real friend's hand or record it early", async ({
  page: host,
  browser,
}) => {
  const original = start.blackjack;
  const password = "blackjack opening rule fixture password";
  const invite = randomBytes(32).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: invite,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
  });
  const other = await context.newPage();
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw Error("fixture server");
    const url = "http://127.0.0.1:" + address.port;
    for (const [p, username] of [
      [host, "opening_natural"],
      [other, "opening_friend"],
    ] as const) {
      const register = await p.request.post(url + "/api/register", {
        headers: { Origin: url },
        data: { username, password, inviteCode: invite },
      });
      expect(register.status()).toBe(201);
    }
    start.blackjack = (names) => new Blackjack(names, [0, 9, 7, 20, 4]);
    await host.goto(url);
    await host
      .getByRole("button", { name: "블랙잭 2–6인", exact: true })
      .click();
    await memberName(host, "민트");
    await host
      .getByRole("dialog")
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await expect(host.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
    await other.goto(host.url());
    await memberName(other, "망고");
    await other.getByRole("button", { name: "입장하기", exact: true }).click();
    await expect(host.locator(".waitingSeating")).toContainText("망고");
    await host.getByRole("button", { name: "게임 시작", exact: true }).click();
    const hit = other.getByRole("button", { name: "한 장 더", exact: true });
    const stand = other.getByRole("button", { name: "그만 받기", exact: true });
    await expect(host.locator(".blackjackScore")).toContainText("21점");
    await expect(host.locator(".tableBrief")).toContainText(
      "내 점수 확정 · 다른 참가자가 진행 중",
    );
    await expect(other.locator(".blackjackScore")).toContainText("16점");
    await expect(hit).toBeEnabled();
    await expect(stand).toBeEnabled();
    for (const p of [host, other]) {
      await expect(p.locator(".roomStage")).toHaveAttribute(
        "data-phase",
        "playing",
      );
      await expect(p.locator(".winner")).toHaveCount(0);
      await expect(p.locator(".tableSeats [data-rank]")).toHaveCount(0);
      expect(
        (
          (await (
            await p.request.get(url + "/api/account")
          ).json()) as AccountResponse
        ).profile?.byGame.blackjack?.draw ?? 0,
      ).toBe(0);
    }
    // A natural and a hit to 21 have equal rank under this table's no-dealer rules.
    await hit.focus();
    await other.keyboard.press("Enter");
    for (const p of [host, other]) {
      await expect(p.locator(".winner")).toBeVisible();
      const result = p.getByRole("region", { name: "게임 결과" });
      await expect(
        result.getByRole("heading", { name: "무승부", exact: true }),
      ).toBeVisible();
      await expect(result.locator(".finishStatement")).toHaveText(
        "민트 · 망고 공동 1위 · 21점",
      );
      await expect(p.locator(".tableSeats [data-rank]").first()).toBeAttached();
      await expect
        .poll(
          async () =>
            (
              (await (
                await p.request.get(url + "/api/account")
              ).json()) as AccountResponse
            ).profile?.byGame.blackjack?.draw,
        )
        .toBe(1);
    }
  } finally {
    start.blackjack = original;
    await context.close();
    await stop();
  }
});
