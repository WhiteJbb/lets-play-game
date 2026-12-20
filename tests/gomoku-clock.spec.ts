import { expect, test, type Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { createServer } from "vite";
import { createApp } from "../server/app.ts";
import { chooseOption } from "./table-select-driver.ts";
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
test("gomoku clock actual two clients, correct colors, reload and PC/fullscreen", async ({
  page: a,
  browser,
}, info) => {
  test.setTimeout(180000);
  const invite = randomBytes(32).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: invite,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error("No address");
  const url = `http://127.0.0.1:${addr.port}`;
  const b = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors: string[] = [];
  for (const p of [a, b]) p.on("pageerror", (e) => errors.push(e.message));
  try {
    expect(
      (
        await a.request.post(url + "/api/register", {
          headers: { Origin: url },
          data: {
            username: "gomoku_browser",
            password: "test chess controls passphrase",
            inviteCode: invite,
          },
        })
      ).status(),
    ).toBe(201);
    await a.setViewportSize({ width: 1280, height: 720 });
    await a.goto(url);
    await button(a, "오목 2인").click();
    await a
      .getByRole("dialog")
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await expect(a.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
    await b.goto(a.url());
    await b.getByLabel("닉네임").fill("오목친구");
    await button(b, "입장하기").click();
    await expect(b.locator(".roomTitle")).toBeVisible();
    await chooseOption(
      a.getByRole("combobox", { name: "오목 제한 시간" }),
      "15+10",
    );
    await expect(
      b.getByRole("combobox", { name: "오목 제한 시간" }),
    ).toBeDisabled();
    await button(a, "게임 시작").click();
    await expect(a.locator(".chessClockFace")).toHaveCount(2);
    await expect(a.locator(".chessClockFace").first()).toContainText("흑");
    await expect(a.locator(".chessClockFace").nth(1)).toContainText("백");
    await a.locator('[data-point="112"]').click();
    await b.locator('[data-point="0"]').click();
    await a.reload();
    await expect(a.locator('[data-point="112"] i.dark')).toBeVisible();
    for (const [width, height] of [
      [1280, 720],
      [1440, 900],
      [1920, 1080],
      [2560, 1080],
    ]) {
      await a.setViewportSize({ width, height });
      for (const full of [false, true]) {
        if (full) await button(a, "전체 화면").click();
        await expect(a.locator(".roomStage")).toHaveAttribute(
          "data-fullscreen",
          full ? "native" : "normal",
        );
        await a.screenshot({
          path: info.outputPath(`gomoku-${width}-${full}.png`),
        });
        for (const selector of [".woodGrid", ".gomokuKey", ".chessClockFace"])
          for (const el of await a.locator(selector).all()) {
            const box = await el.boundingBox();
            expect(box).not.toBeNull();
            expect(box!.x).toBeGreaterThanOrEqual(0);
            expect(box!.y).toBeGreaterThanOrEqual(0);
            expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
            expect(
              box!.y + box!.height,
              `${selector} ${width} ${full}`,
            ).toBeLessThanOrEqual(height + 1);
          }
        for (const clock of await a.locator(".chessClockFace").all()) {
          const outer = (await clock.boundingBox())!;
          const digits = (await clock.locator("time").boundingBox())!;
          expect(digits.x).toBeGreaterThanOrEqual(outer.x);
          expect(digits.x + digits.width).toBeLessThanOrEqual(
            outer.x + outer.width + 1,
          );
        }
        if (full) await button(a, "전체 화면 종료").click();
      }
    }
    expect(errors).toEqual([]);
  } finally {
    await b.close();
    await stop();
    server.close();
  }
});

test("gomoku debug shares presets, black-first clock, timeout and reset", async ({
  page,
}) => {
  const vite = await createServer({ server: { host: "127.0.0.1", port: 0 } });
  await vite.listen();
  const address = vite.httpServer!.address();
  if (!address || typeof address === "string") throw Error("No Vite address");
  try {
    await page.clock.install();
    await page.goto(`http://127.0.0.1:${address.port}/debug`);
    await page.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
    await chooseOption(
      page.getByRole("combobox", { name: "미리볼 게임" }),
      "gomoku",
    );
    await chooseOption(
      page.getByRole("combobox", { name: "오목 제한 시간" }),
      "3+2",
    );
    await button(page, "게임 시작").click();
    await expect(page.locator(".chessClockFace").first()).toHaveAttribute(
      "data-running",
      "true",
    );
    await page.locator('[data-point="112"]').click();
    await expect(page.locator(".chessClockFace").nth(1)).toHaveAttribute(
      "data-running",
      "true",
    );
    await page.clock.fastForward(180100);
    await expect(page.locator(".finishVerdict h2")).toHaveText("승리");
    await expect(page.locator(".finishStatement")).toContainText("민트 승리");
    await expect(page.locator(".finishStatement")).toContainText("시간 초과");
    await button(page, "결과 닫기").click();
    await button(page, "초기화").click();
    await chooseOption(
      page.getByRole("combobox", { name: "오목 제한 시간" }),
      "unlimited",
    );
    await button(page, "게임 시작").click();
    await expect(page.locator(".chessClockFace")).toHaveCount(0);
    await page.clock.fastForward(180100);
    await expect(page.locator(".finishVerdict")).toHaveCount(0);
    await page.locator('[data-point="112"]').click();
    await expect(page.locator('[data-point="112"] i.dark')).toBeVisible();
  } finally {
    await vite.close();
  }
});
