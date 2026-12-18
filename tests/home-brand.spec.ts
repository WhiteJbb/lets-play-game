import { memberName } from "./fixtures/nickname.ts";
import express from "express";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Blackjack } from "../server/cards.ts";

const button = (page: Page, label: string) =>
  page.getByRole("button", { name: label, exact: true });
const brand = (page: Page) =>
  page.getByRole("link", { name: "TABLE NO. 5 메인페이지", exact: true });

test("the logo goes Home while waiting, playing, and at results without releasing the live seat", async ({
  browser,
  page: host,
}) => {
  const guest = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  const old = start.blackjack;
  start.blackjack = (names) => {
    const game = new Blackjack(names);
    game.hands = [
      [9, 7],
      [8, 19],
    ];
    game.states = ["playing", "playing"];
    game.turn = 0;
    game.result = undefined;
    game.outcomes = undefined;
    return game;
  };
  const invite = randomBytes(32).toString("base64url");
  const running = createApp({ dbPath: ":memory:", signupInviteCode: invite });
  running.app.use(express.static("dist"));
  running.server.listen(0, "127.0.0.1");
  await once(running.server, "listening");
  try {
    const address = running.server.address();
    if (!address || typeof address === "string") throw Error("fixture server");
    const url = "http://127.0.0.1:" + address.port;
    expect(
      (
        await host.request.post(url + "/api/register", {
          headers: { Origin: url },
          data: {
            username: "logo_host",
            password: "unique fixture password here",
            inviteCode: invite,
          },
        })
      ).status(),
    ).toBe(201);
    await host.goto(url);
    await expect(brand(host)).toHaveAttribute("href", "/");
    await brand(host).focus();
    await brand(host).press("Enter");
    await expect(host.locator(".clubLobby")).toBeVisible();
    await button(host, "블랙잭 2–6인").click();
    await memberName(host, "민트");
    await host
      .getByRole("dialog")
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await expect(host.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
    const room = new URL(host.url()).searchParams.get("room");
    expect(room).not.toBeNull();
    const roomUrl = host.url();
    await guest.goto(roomUrl);
    await guest.getByLabel("닉네임").fill("망고");
    await button(guest, "입장하기").click();
    await expect(
      guest.locator(".waitingSeat").filter({ hasText: "민트" }),
    ).not.toContainText("복귀 대기");
    await brand(host).focus();
    await brand(host).press("Enter");
    await expect(host).toHaveURL(url + "/");
    await expect(button(host, "대기실로 돌아가기")).toBeFocused();
    await expect(
      guest.locator(".waitingSeat").filter({ hasText: "민트" }),
    ).toBeVisible();
    await expect(
      guest.locator(".waitingSeat").filter({ hasText: "민트" }),
    ).not.toContainText("복귀 대기");
    await host.getByRole("link", { name: "게임 둘러보기" }).click();
    await expect(button(host, "대기실로 돌아가기")).toHaveCount(1);
    await expect(host.getByLabel("방 코드 또는 초대 링크")).toHaveCount(0);
    await button(host, "오목 2인").click();
    const gameDetails = host.getByRole("dialog", { name: "오목", exact: true });
    await expect(
      gameDetails.getByRole("button", { name: "게임 방법" }),
    ).toBeVisible();
    await expect(
      gameDetails.getByRole("button", { name: "방 만들기", exact: true }),
    ).toHaveCount(0);
    await gameDetails
      .getByRole("button", { name: "닫기", exact: true })
      .click();
    await host.goBack();
    await expect(host.locator(".roomStage")).toHaveAttribute(
      "data-phase",
      "waiting",
    );
    await expect(host).toHaveURL(roomUrl);
    await host.goForward();
    await expect(button(host, "대기실로 돌아가기")).toBeVisible();

    // Explicit-at-Home survives a reload; the same authoritative seat resumes.
    await host.reload();
    await expect(button(host, "대기실로 돌아가기")).toBeVisible();
    await expect(host).toHaveURL(url + "/");
    await button(host, "대기실로 돌아가기").click();
    await expect(host.locator(".waiting h1")).toBeFocused();
    await button(host, "게임 시작").click();
    await expect(guest.locator(".roomStage")).toHaveAttribute(
      "data-phase",
      "playing",
    );
    const rev = await guest.locator("main.room").getAttribute("data-revision");
    await button(host, "전체 화면").click();
    await expect(host.locator(".roomStage")).toHaveAttribute(
      "data-fullscreen",
      /native|focus/,
    );
    await host
      .locator(".roomTitle")
      .getByRole("link", { name: "TABLE NO. 5 메인페이지" })
      .click();
    await expect(button(host, "게임으로 돌아가기")).toBeVisible();
    await expect
      .poll(() => host.evaluate(() => document.fullscreenElement === null))
      .toBe(true);
    await expect(guest.locator("main.room")).toHaveAttribute(
      "data-revision",
      rev!,
    );
    await expect(
      guest.getByText("연결이 끊긴 자리는", { exact: false }),
    ).toHaveCount(0);
    await button(host, "게임으로 돌아가기").click();
    await expect(host.locator(".roomStage")).toHaveAttribute(
      "data-phase",
      "playing",
    );
    await button(host, "그만 받기").click();
    await brand(host).click();
    await expect(button(host, "게임으로 돌아가기")).toBeVisible();
    await button(guest, "그만 받기").click();
    await expect(guest.locator(".roomStage")).toHaveAttribute(
      "data-phase",
      "result",
    );
    await button(host, "게임으로 돌아가기").click();
    await expect(host.locator(".roomStage")).toHaveAttribute(
      "data-phase",
      "result",
    );
    await expect(host).toHaveURL(roomUrl);
    await brand(guest).click();
    await expect(button(guest, "게임으로 돌아가기")).toBeVisible();
    await button(guest, "게임으로 돌아가기").click();
    await expect(guest.locator(".roomStage")).toHaveAttribute(
      "data-phase",
      "result",
    );
  } finally {
    await guest.close();
    await running.stop();
    start.blackjack = old;
  }
});
