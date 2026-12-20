import { expect, test, type Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { createApp } from "../server/app.ts";
import { chooseOption } from "./table-select-driver.ts";

const point = (p: Page, x: number, y: number) =>
  p.locator(`.woodGrid button[data-point="${x + y * 15}"]`);
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });

test("Renju: real two-seat game rejects black 33, shows reasons, fits PC/fullscreen and settles", async ({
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
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("No test address");
  const url = "http://127.0.0.1:" + address.port;
  const b = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors: string[] = [];
  for (const p of [a, b])
    p.on("pageerror", (error) => errors.push(error.message));
  try {
    expect(
      (
        await a.request.post(url + "/api/register", {
          headers: { Origin: url },
          data: {
            username: "renju_host",
            password: "renju test password",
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
    await b.getByLabel("닉네임").fill("백돌친구");
    await button(b, "입장하기").click();
    await expect(b.locator(".roomTitle")).toBeVisible();
    await button(a, "게임 시작").click();
    await expect(a.locator(".woodGrid")).toBeVisible();
    const black = [
      [6, 7],
      [8, 7],
      [7, 6],
      [7, 8],
    ];
    const white = [
      [0, 0],
      [2, 0],
      [4, 0],
      [6, 0],
    ];
    for (let n = 0; n < 4; n++) {
      await point(a, ...(black[n] as [number, number])).click();
      await expect(
        point(b, ...(black[n] as [number, number])).locator("i.dark"),
      ).toHaveCount(1);
      await point(b, ...(white[n] as [number, number])).click();
      await expect(
        point(a, ...(white[n] as [number, number])).locator("i.white"),
      ).toHaveCount(1);
    }
    for (const p of [a, b])
      await expect(point(p, 7, 7)).toHaveAttribute(
        "data-forbidden",
        "double-three",
      );
    await expect(point(a, 7, 7)).toBeDisabled();
    // It stays keyboard-inspectable, but activation never sends a move.
    await point(a, 7, 7).focus();
    await expect(a.locator(".renjuStatus")).toContainText("삼삼 금수예요");
    await point(a, 7, 7).press("Enter");
    await expect(point(a, 7, 7).locator("i.dark")).toHaveCount(0);
    await expect(a.locator(".gomokuKey > strong")).toHaveText("9번째 수");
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
        await a.evaluate(() => document.fonts.ready);
        await point(a, 7, 7).hover();
        await expect(a.locator(".renjuStatus")).toBeVisible();
        expect(await point(a,7,7).evaluate(el => getComputedStyle(el,"::after").content)).toBe("none");
        const bounds = await a.locator(".woodGrid").boundingBox();
        expect(bounds).not.toBeNull();
        expect(bounds!.x).toBeGreaterThanOrEqual(0);
        expect(bounds!.y).toBeGreaterThanOrEqual(0);
        expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width + 1);
        expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(height + 1);
        const legend = await a.locator(".gomokuFoot").boundingBox();
        expect(legend!.y + legend!.height).toBeLessThanOrEqual(height + 1);
        await a.screenshot({
          path: info.outputPath(
            `renju-${width}-${height}-${full ? "full" : "normal"}.png`,
          ),
        });
        if (full) await button(a, "전체 화면 종료").click();
      }
    }
    await a.setViewportSize({ width: 1280, height: 720 });
    // A legal alternative remains playable after the attempted forbidden move.
    await point(a, 5, 7).click();
    await expect(point(b, 5, 7).locator("i.dark")).toHaveCount(1);
    await expect(b.locator(".woodGrid [data-forbidden]")).toHaveCount(0);
    await point(b, 1, 0).click();
    await point(a, 4, 7).click();
    await point(b, 3, 0).click();
    for (const [p, outcome] of [
      [a, "패배"],
      [b, "승리"],
    ] as const) {
      const result = p.getByRole("region", { name: "게임 결과" });
      await expect(
        result.getByRole("heading", { name: outcome, exact: true }),
      ).toBeVisible();
      await expect(result.locator(".finishStatement")).toHaveText(
        "백돌친구 승리",
      );
    }
    await button(a, "결과 닫기").click();
    await a.getByRole("button", { name: /게임 방법|룰북/ }).click();
    await expect(
      a.getByRole("dialog", { name: "오목", exact: true }),
    ).toContainText("흑만 삼삼·사사·장목 금지");
    expect(errors).toEqual([]);
  } finally {
    await b.close();
    await stop();
  }
});

test("Renju: solo debug uses the same true-three rules and white-unrestricted turn", async ({
  page: p,
}) => {
  await p.goto("http://127.0.0.1:4318/debug");
  await p.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
  await chooseOption(
    p.getByRole("combobox", { name: "미리볼 게임" }),
    "gomoku",
  );
  await button(p, "게임 시작").click();
  for (const [seat, x, y] of [
    [0, 6, 7],
    [1, 0, 0],
    [0, 8, 7],
    [1, 2, 0],
    [0, 7, 6],
    [1, 4, 0],
    [0, 7, 8],
    [1, 6, 0],
  ]) {
    await p.getByRole("group", { name: "조작할 좌석" }).getByRole("button").nth(seat).click();
    await point(p, x, y).click();
  }
  await p.getByRole("group", { name: "조작할 좌석" }).getByRole("button").nth(0).click();
  await expect(point(p, 7, 7)).toHaveAttribute(
    "data-forbidden",
    "double-three",
  );
  await point(p, 5, 7).click();
  await p.getByRole("group", { name: "조작할 좌석" }).getByRole("button").nth(1).click();
  await expect(point(p, 7, 7)).toBeEnabled();
  await point(p, 7, 7).click();
  await expect(point(p, 7, 7).locator("i.white")).toHaveCount(1);
});
