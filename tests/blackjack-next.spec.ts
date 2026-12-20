import { memberName } from "./fixtures/nickname.ts";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import type { AccountResponse } from "../shared/account.ts";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Blackjack } from "../server/cards.ts";

const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const result = (p: Page) => p.getByRole("region", { name: "게임 결과" });
const stage = (p: Page) => p.locator(".roomStage");
const rev = (p: Page) =>
  p.locator("main[data-revision]").getAttribute("data-revision");

test("Blackjack next hand preserves seats and writes each outcome exactly once, including restart from a natural tie", async ({
  page: host,
  browser,
}, info) => {
  let deals = 0;
  const original = start.blackjack;
  start.blackjack = (names) => {
    const g = new Blackjack(names);
    g.hands = [
      [
        [9, 7],
        [8, 19],
      ],
      [
        [12, 22],
        [3, 24],
      ],
      [
        [12, 6],
        [25, 19],
      ],
      [
        [0, 12],
        [13, 25],
      ],
      [
        [1, 4],
        [2, 6],
      ],
    ][deals++]!.map((cards) => [...cards]);
    g.stock = [5];
    g.turn = 0;
    g.states = ["playing", "playing"];
    g.result = undefined;
    g.outcomes = undefined;
    g.advance();
    return g;
  };
  const code = randomBytes(32).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: code,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const guest = await browser.newPage({
    viewport: { width: 320, height: 750 },
    isMobile: true,
    hasTouch: true,
  });
  const errs: string[] = [];
  for (const p of [host, guest])
    p.on("pageerror", (err) => errs.push(err.message));
  try {
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("fixture server address");
    const url = "http://127.0.0.1:" + address.port;
    for (const [p, username] of [
      [host, "next_mint"],
      [guest, "next_plum"],
    ] as const) {
      expect(
        (
          await p.request.post(url + "/api/register", {
            headers: { Origin: url },
            data: {
              username,
              password: "local next hand test password",
              inviteCode: code,
            },
          })
        ).status(),
      ).toBe(201);
    }
    async function record(p: Page) {
      const account = (await (
        await p.request.get(url + "/api/account")
      ).json()) as AccountResponse;
      return account.profile;
    }
    await host.goto(url);
    await button(host, "블랙잭 2–6인").click();
    const book = host.getByRole("dialog");
    await memberName(host, "민트");
    await book.getByRole("button", { name: "방 만들기", exact: true }).click();
    await expect(host.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
    const room = host.url();
    await guest.goto(room);
    await memberName(guest, "망고");
    await button(guest, "입장하기").tap();
    await expect(host.locator(".waitingSeating")).toContainText("망고");

    // Record every observable room phase during a rematch. Restart never goes
    // through waiting or does another lobby/room entry.
    await host.evaluate(() => {
      const root = document.querySelector(".roomStage")!;
      const data = root as HTMLElement;
      const states: string[] = [];
      (window as Window & { handPhases?: string[] }).handPhases = states;
      new MutationObserver(() => states.push(data.dataset.phase!)).observe(
        root,
        {
          attributes: true,
          attributeFilter: ["data-phase"],
        },
      );
    });
    await button(host, "게임 시작").click();
    await button(host, "한 장 더").click();
    await expect(host.locator(".blackjackScene")).toHaveAttribute(
      "data-bust",
      "true",
    );
    await button(guest, "그만 받기").tap();
    await expect(result(host)).toHaveAttribute("data-outcome", "loss");
    await expect(result(guest)).toHaveAttribute("data-outcome", "win");
    await expect(result(guest).locator("li").first()).toHaveAttribute(
      "data-seat-outcome",
      "win",
    );
    await expect(
      result(guest).getByRole("heading", { name: "승리", exact: true }),
    ).toBeVisible();
    await expect(result(guest).locator(".finishStatement")).toHaveText(
      "망고 승리 · 16점",
    );
    await expect(result(guest).locator(".finishLaurel")).toBeVisible();
    await expect(result(host).locator(".finishLaurel")).toHaveCount(0);
    await expect(button(guest, "다음 판")).toHaveCount(0);
    await expect(result(host).locator(".rankExperience")).toHaveText("+20 XP");
    const firstResult = await rev(host);
    await guest.goto("about:blank");
    await expect(button(host, "다음 판")).toBeDisabled();
    expect(await rev(host)).toBe(firstResult);
    expect(deals).toBe(1);
    await guest.goto(room);
    await expect(stage(guest)).toHaveAttribute("data-phase", "result");
    await expect(result(guest)).toHaveCount(0);
    await button(guest, "결과 자세히 보기").click();
    await expect(
      result(guest).getByRole("heading", { name: "승리", exact: true }),
    ).toBeVisible();
    await expect(result(guest).locator(".finishStatement")).toHaveText(
      "망고 승리 · 16점",
    );
    await expect(button(host, "다음 판")).toBeEnabled();
    await expect(result(guest).locator(".rankExperience")).toHaveText("+20 XP");
    expect((await record(host))?.byGame.blackjack).toEqual({
      win: 0,
      loss: 1,
      draw: 0,
    });

    await button(host, "다음 판").focus();
    await host.keyboard.press("Enter");
    await expect(stage(host)).toHaveAttribute("data-phase", "playing");
    await expect(host.locator(".felt")).toBeFocused();
    await expect(button(host, "그만 받기")).toBeEnabled();
    await expect(guest.locator(".tableSeats [data-rank]")).toHaveCount(0);
    await expect(host.locator(".tableSeats [data-rank]")).toHaveCount(0);
    await expect(host.locator(".blackjackScene")).toHaveAttribute(
      "data-bust",
      "false",
    );
    await expect(host.locator(".blackjackScore")).toContainText("20점");
    await expect(host.locator(".hand .card[data-rank]")).toHaveCount(2);
    await expect(result(guest)).toHaveCount(0);
    expect(host.url()).toBe(room);
    expect(guest.url()).toBe(room);
    await guest.reload();
    await expect(guest.locator(".tableSeats [data-rank]")).toHaveCount(0);
    await expect(guest.locator(".selfTag")).toContainText("망고");
    await button(host, "그만 받기").click();
    await button(guest, "그만 받기").tap();
    await expect(result(host)).toHaveAttribute("data-outcome", "win");
    await expect(result(host).locator(".finishLaurel")).toBeVisible();
    await expect
      .poll(() =>
        result(host)
          .locator(".finishLaurel")
          .evaluate((img) => (img as HTMLImageElement).naturalWidth),
      )
      .toBeGreaterThan(0);
    expect(
      (await button(host, "다음 판").boundingBox())!.height,
    ).toBeGreaterThanOrEqual(44);
    await host.evaluate(() => scrollTo(0, 0));
    await host.screenshot({
      path: info.outputPath("blackjack-next-desktop.png"),
    });

    await host.setViewportSize({ width: 320, height: 750 });
    const bounds = await button(host, "다음 판").boundingBox();
    expect(bounds?.height).toBeGreaterThanOrEqual(44);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320);
    expect(
      await host.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
    await host.evaluate(() => scrollTo(0, 0));
    await host.screenshot({ path: info.outputPath("blackjack-next-320.png") });
    await button(host, "마지막 판 보기").click();
    await expect(host.locator(".felt")).toBeFocused();
    await expect(host.locator(".tableSeats [data-rank]").first()).toBeVisible();
    await expect(button(host, "다음 판")).toHaveCount(0);
    await button(host, "결과 자세히 보기").click();
    await expect(button(host, "결과 닫기")).toBeFocused();
    await expect(button(host, "다음 판")).toBeEnabled();

    await button(host, "다음 판").click();
    await expect(stage(guest)).toHaveAttribute("data-phase", "playing");
    await button(host, "그만 받기").click();
    await button(guest, "그만 받기").tap();
    await expect(result(host)).toHaveAttribute("data-outcome", "draw");
    await expect(
      result(guest).getByRole("heading", { name: "무승부", exact: true }),
    ).toBeVisible();
    await expect(result(host).locator(".finishLaurel")).toHaveCount(0);
    await expect(
      result(host).locator('[data-seat-outcome="draw"]'),
    ).toHaveCount(2);
    await expect(result(host).locator(".rankExperience")).toHaveText("+20 XP");
    expect((await record(host))?.byGame.blackjack).toEqual({
      win: 1,
      loss: 1,
      draw: 1,
    });
    expect((await record(guest))?.byGame.blackjack).toEqual({
      win: 1,
      loss: 1,
      draw: 1,
    });

    const secondResult = await rev(host);
    await button(host, "다음 판").focus();
    await host.keyboard.down("Enter");
    await expect(
      result(host).getByRole("heading", { name: "무승부", exact: true }),
    ).toBeVisible();
    await expect(result(host).locator(".finishStatement")).toHaveText(
      "민트 · 망고 공동 1위 · 21점",
    );
    await expect(button(host, "결과 닫기")).toBeFocused();
    expect(await rev(host)).not.toBe(secondResult);
    // Holding Enter cannot advance the instant result as an accidental second tap.
    await host.keyboard.down("Enter");
    await host.keyboard.up("Enter");
    await expect(stage(host)).toHaveAttribute("data-phase", "result");
    expect(deals).toBe(4);
    expect((await record(host))?.recent).toHaveLength(4);
    expect((await record(guest))?.byGame.blackjack).toEqual({
      win: 1,
      loss: 1,
      draw: 2,
    });

    await button(host, "다음 판").focus();
    await host.keyboard.press("Enter");
    await expect(stage(host)).toHaveAttribute("data-phase", "playing");
    expect(
      await host.evaluate(
        () => (window as Window & { handPhases?: string[] }).handPhases,
      ),
    ).toEqual([
      "playing",
      "result",
      "playing",
      "result",
      "playing",
      "result",
      "playing",
    ]);
    // A started but abandoned hand does not become a recorded match.
    await button(host, "현재 판 중단하기").click();
    await host
      .getByRole("alertdialog")
      .getByRole("button", { name: "판 끝내기", exact: true })
      .click();
    await expect(stage(host)).toHaveAttribute("data-phase", "waiting");
    expect((await record(host))?.recent).toHaveLength(4);
    expect((await record(guest))?.recent).toHaveLength(4);
    expect(errs).toEqual([]);
  } finally {
    start.blackjack = original;
    await guest.close();
    await stop();
  }
});
