import { expect, test, type Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { createApp } from "../server/app.ts";
import { chooseOption } from "./table-select-driver.ts";
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const act = async (p: Page, from: string, to: string) => {
  await p.locator(`[data-square="${from}"]`).click();
  await p.locator(`[data-square="${to}"]`).click();
};
test("chess live controls, clock, reconnect, agreed draw and resignation fit PC/fullscreen", async ({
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
            username: "chess_browser",
            password: "test chess controls passphrase",
            inviteCode: invite,
          },
        })
      ).status(),
    ).toBe(201);
    await a.setViewportSize({ width: 1280, height: 720 });
    await a.goto(url);
    await button(a, "체스 2인").click();
    await a
      .getByRole("dialog")
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await expect(a.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
    await b.goto(a.url());
    await b.getByLabel("닉네임").fill("체스친구");
    await button(b, "입장하기").click();
    await expect(b.locator(".roomTitle")).toBeVisible();
    await chooseOption(
      a.getByRole("combobox", { name: "체스 제한 시간" }),
      "3+2",
    );
    await expect(
      b.getByRole("combobox", { name: "체스 제한 시간" }),
    ).toBeDisabled();
    await button(a, "게임 시작").click();
    await expect(a.locator(".chessClockFace")).toHaveCount(2);
    await expect(button(b, "기권")).toBeEnabled();
    await expect(button(a, "무승부 제안")).toBeDisabled();
    await act(a, "e2", "e4");
    await act(b, "e7", "e5");
    await button(b, "무승부 제안").click();
    await expect(a.locator(".chessDrawOffer")).toContainText("체스친구");
    for (const [width, height] of [
      [1280, 720],
      [1440, 900],
      [1920, 1080],
      [2560, 1080],
    ]) {
      await a.setViewportSize({ width, height });
      for (const full of [false, true]) {
        if (full) await button(a, "전체 화면").click();
        else await a.evaluate(() => window.scrollTo(0, 0));
        await expect(a.locator(".roomStage")).toHaveAttribute(
          "data-fullscreen",
          full ? "native" : "normal",
        );
        await a.screenshot({
          path: info.outputPath(`check-${width}-${full}.png`),
        });
        for (const selector of [
          ".duelGrid",
          ".chessMatchControls",
          ".chessClockFace",
          ".selfSeat",
        ])
          for (const el of await a.locator(selector).all()) {
            const box = await el.boundingBox();
            expect(box).not.toBeNull();
            expect(box!.x).toBeGreaterThanOrEqual(0);
            expect(box!.y).toBeGreaterThanOrEqual(0);
            expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
            expect(
              box!.y + box!.height,
              `${selector} ${width} fullscreen=${full}`,
            ).toBeLessThanOrEqual(height + 1);
          }
        await a.screenshot({
          path: info.outputPath(
            `chess-${width}-${full ? "full" : "normal"}.png`,
          ),
        });
        if (full) await button(a, "전체 화면 종료").click();
      }
    }
    await a.reload();
    await expect(a.locator(".chessDrawOffer")).toBeVisible();
    await button(a, "계속 두기").click();
    await expect(b.locator(".chessDrawOffer")).toHaveCount(0);
    await button(a, "무승부 제안").click();
    await button(b, "무승부 수락").click();
    await expect(a.locator(".finishVerdict h2")).toContainText("무승부");
    await button(a, "다시 하기").click();
    await expect(button(b, "기권")).toBeEnabled();
    await button(b, "기권").click();
    await expect(b.getByRole("alertdialog")).toContainText(
      "이번 판을 기권할까요",
    );
    await b
      .getByRole("alertdialog")
      .getByRole("button", { name: "기권하기", exact: true })
      .click();
    await expect(a.locator(".finishVerdict h2")).toContainText("승리");
    await button(a, "대기실로").click();
    await chooseOption(a.getByRole("combobox", { name: "체스 제한 시간" }), "unlimited");
    await button(a, "게임 시작").click();
    await a.setViewportSize({width:1280,height:720});
    await expect(a.locator(".chessClockFace")).toHaveCount(0);
    await act(a,"e2","e4"); await act(b,"e7","e5"); await button(b,"무승부 제안").click();
    const actions = await a.locator(".chessMatchControls").boundingBox();
    expect(actions!.y+actions!.height).toBeLessThanOrEqual(721);
    expect(errors).toEqual([]);
  } finally {
    await b.close();
    await stop();
  }
});
