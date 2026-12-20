import { expect, test, type Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { createApp } from "../server/app.ts";
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const point = (p: Page, x: number, y: number) =>
  p.locator(`.woodGrid button[data-point="${x + y * 15}"]`);
test("waiting player actions: click, context menu, keyboard, friend states and clear outcomes", async ({
  page: a,
  browser,
}, info) => {
  test.setTimeout(120000);
  const invite = randomBytes(32).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: invite,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error("fixture");
  const url = `http://127.0.0.1:${addr.port}`;
  const b = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors: string[] = [];
  for (const p of [a, b]) p.on("pageerror", (e) => errors.push(e.message));
  async function register(p: Page, name: string) {
    expect(
      (
        await p.request.post(url + "/api/register", {
          headers: { Origin: url },
          data: {
            username: name,
            password: "lobby test password",
            inviteCode: invite,
          },
        })
      ).status(),
    ).toBe(201);
  }
  const menu = (p: Page) => p.locator(".seatContactDialog");
  const peer = (p: Page, name: string) =>
    p.getByRole("button", { name: name + " · 플레이어 메뉴", exact: true });
  try {
    await a.setViewportSize({ width: 1280, height: 720 });
    await register(a, "lobby_host");
    await register(b, "lobby_peer");
    await a.goto(url);
    await button(a, "오목 2인").click();
    await a
      .getByRole("dialog")
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await expect(a.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
    await b.goto(a.url());
    await button(b, "입장하기").click();
    await expect(peer(a, "lobby_peer")).toBeVisible();
    await peer(a, "lobby_peer").click({ button: "right" });
    await expect(menu(a)).toBeVisible();
    await expect(menu(a)).toContainText("함께한 플레이어"); // opening alone did not send
    await menu(a)
      .getByRole("button", { name: "친구 추가", exact: true })
      .click();
    await expect(menu(a)).toContainText("친구 요청을 보냈어요");
    await a.screenshot({ path: info.outputPath("friend-request-720.png") });
    await a.keyboard.press("Escape");
    await expect(peer(a, "lobby_peer")).toBeFocused();
    await peer(b, "lobby_host").focus();
    await b.keyboard.press("Enter");
    await expect(menu(b)).toContainText("이 플레이어가 친구 요청");
    await menu(b)
      .getByRole("button", { name: "친구 요청 수락", exact: true })
      .click();
    await expect(menu(b)).toContainText("이미 친구예요");
    await b.keyboard.press("Escape");
    await peer(a, "lobby_peer").click();
    await expect(menu(a)).toContainText("이미 친구예요");
    await menu(a).getByRole("button", { name: "전적 보기", exact: true }).click();
    await expect(a.getByRole("dialog", { name: "lobby_peer 님과의 전적" })).toBeVisible();
    await a.keyboard.press("Escape");
    await expect(peer(a, "lobby_peer")).toBeFocused();
    await peer(a, "lobby_host").click();
    await expect(menu(a)).toContainText("내 자리예요");
    await expect(
      menu(a).getByRole("button", { name: "친구 추가", exact: true }),
    ).toHaveCount(0);
    await a.keyboard.press("Escape");
    await button(a, "게임 시작").click();
    for (let i = 0; i < 4; i++) {
      await point(a, 2 + i, 3).click();
      await point(b, 2 + i, 6).click();
    }
    await point(a, 6, 3).click();
    await expect(a.locator(".finishTitle h2")).toHaveText("승리");
    await expect(b.locator(".finishTitle h2")).toHaveText("패배");
    const dialog = a.locator(".outcomeDialog");
    for (const [width, height] of [
      [1280, 720],
      [1920, 1080],
    ]) {
      await a.setViewportSize({ width, height });
      if (width === 1920) {
        await a.keyboard.press("Escape");
        await button(a, "전체 화면").click();
        await button(a, "결과 자세히 보기").click();
      }
      await expect(dialog).toBeVisible();
      const box = await dialog.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.y).toBeGreaterThanOrEqual(0);
      expect(box!.y + box!.height).toBeLessThanOrEqual(height);
      const primary = await dialog
        .getByRole("button", { name: "다시 하기", exact: true })
        .boundingBox();
      expect(primary!.y + primary!.height).toBeLessThanOrEqual(height);
      expect(
        await dialog.evaluate((n) => n.scrollWidth - n.clientWidth),
      ).toBeLessThanOrEqual(1);
      await a.screenshot({ path: info.outputPath(`result-${width}.png`) });
    }
    await b.screenshot({ path: info.outputPath("result-loss-720.png") });
    await a.keyboard.press("Escape");
    await expect(button(a, "결과 자세히 보기")).toBeFocused();
    await button(a, "전체 화면 종료").click();
    await button(a, "결과 자세히 보기").click();
    await button(a, "대기실로").click();
    await a.setViewportSize({ width: 1280, height: 720 });
    await button(a, "게임 변경").click();
    await a.locator('.waitingPickOption[data-game="chess"]').click();
    await button(a, "게임 시작").click();
    await button(a, "기권").click();
    const confirm = a.getByRole("alertdialog");
    await expect(confirm).toContainText("이번 판을 기권할까요?");
    await expect(
      confirm.getByRole("button", { name: "계속 플레이", exact: true }),
    ).toBeFocused();
    const commit = confirm.getByRole("button", {
      name: "기권하기",
      exact: true,
    });
    await commit.focus();
    await a.keyboard.press("Tab");
    await expect(
      confirm.getByRole("button", { name: "확인 창 닫기", exact: true }),
    ).toBeFocused();
    const cb = await confirm.boundingBox();
    expect(cb!.y + cb!.height).toBeLessThanOrEqual(720);
    await a.screenshot({ path: info.outputPath("confirmation-720.png") });
    await a.keyboard.press("Escape");
    await expect(button(a, "기권")).toBeFocused();
    for (const [p, from, to] of [
      [a, "e2", "e4"],
      [b, "e7", "e5"],
    ] as const) {
      await p.locator(`[data-square="${from}"]`).click();
      await p.locator(`[data-square="${to}"]`).click();
    }
    await button(a, "무승부 제안").click();
    await button(b, "무승부 수락").click();
    await expect(a.locator(".finishTitle h2")).toHaveText("무승부");
    await expect(b.locator(".finishTitle h2")).toHaveText("무승부");
    await a.screenshot({ path: info.outputPath("result-draw-720.png") });
    expect(errors).toEqual([]);
  } finally {
    await b.close();
    await stop();
  }
});
