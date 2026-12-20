import { test, expect } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Stud } from "../server/stud.ts";
const button = (p: any, name: string) =>
  p.getByRole("button", { name, exact: true });
test.use({
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: [
      "--no-sandbox",
      "--disable-gpu",
      "--disable-webgl",
      "--disable-dev-shm-usage",
    ],
  },
});
test("Stud two real PC seats inspect hand payout, continue with carried chips and retain showdown privacy", async ({
  page: a,
  browser,
}, info) => {
  const old = start.stud;
  let g: Stud;
  start.stud = (names) => {
    g = new Stud(names);
    g.street = 7;
    g.hands = [
      [0, 1, 2, 3, 4, 18, 32],
      [12, 25, 38, 51, 5, 19, 33],
    ];
    g.chips = [30, 30];
    g.committed = [10, 10];
    g.paid = [0, 0];
    g.pending = new Set([0, 1]);
    g.turn = 0;
    return g;
  };
  const invite = randomBytes(32).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: invite,
  });
  app.use(express.static("dist"));
  const connections = new Set<any>();
  server.on("connection", (s) => {
    connections.add(s);
    s.on("close", () => connections.delete(s));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const b = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors: string[] = [];
  [a, b].forEach((p) => p.on("pageerror", (e) => errors.push(e.message)));
  try {
    expect(
      (
        await a.request.post(url + "/api/register", {
          headers: { Origin: url },
          data: {
            username: "stud_browser",
            password: "stud browser local password",
            inviteCode: invite,
          },
        })
      ).status(),
    ).toBe(201);
    await a.setViewportSize({ width: 1280, height: 720 });
    await a.goto(url);
    await a.getByRole("button", { name: /세븐 카드 스터드.*2.*6/ }).click();
    await a
      .getByRole("dialog")
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await expect(a.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
    await b.goto(a.url());
    await b.getByLabel("닉네임").fill("포커친구");
    await button(b, "입장하기").click();
    await expect(b.locator(".roomTitle")).toBeVisible();
    await button(a, "게임 시작").click();
    await button(a, "체크").click();
    await button(b, "체크").click();
    for (const p of [a, b]) {
      await expect(p.getByRole("dialog", { name: "칩 정산" })).toBeVisible();
      await expect(p.locator(".studHandFive")).toHaveCount(2);
      await expect(p.locator(".studHandResult")).toContainText(
        "게임은 계속됩니다.",
      );
    }
    expect(g!.result).toBeUndefined();
    expect(g!.chips).toEqual([50, 30]);
    for (const [w, h] of [
      [1280, 720],
      [1920, 1080],
    ]) {
      await a.setViewportSize({ width: w, height: h });
      for (const full of [false, true]) {
        await button(a, "핸드 결과 닫기").click();
        if (full) await button(a, "전체 화면").click();
        await button(a, "핸드 결과 보기").click();
        const dlg = a.getByRole("dialog", { name: "칩 정산" });
        await expect(dlg).toBeVisible();
        const box = await dlg.boundingBox();
        expect(box!.x).toBeGreaterThanOrEqual(0);
        expect(box!.y).toBeGreaterThanOrEqual(0);
        expect(box!.y + box!.height).toBeLessThanOrEqual(h + 1);
        const next = dlg.getByRole("button", {
          name: "다음 핸드",
          exact: true,
        });
        await expect(next).toBeVisible();
        await next.scrollIntoViewIfNeeded();
        const nb = await next.boundingBox();
        expect(nb!.y + nb!.height).toBeLessThanOrEqual(h);
        await a.screenshot({
          path: info.outputPath(`stud-${w}-${full ? "full" : "normal"}.png`),
        });
        if (full) {
          await button(a, "핸드 결과 닫기").click();
          await a.evaluate(() => document.exitFullscreen());
          await button(a, "핸드 결과 보기").click();
        }
      }
    }
    await a.reload();
    await expect(a.getByRole("dialog", { name: "칩 정산" })).toBeVisible();
    await a
      .getByRole("dialog", { name: "칩 정산" })
      .getByRole("button", { name: "다음 핸드", exact: true })
      .click();
    await expect(a.locator(".studHandResult")).toHaveCount(0);
    expect(g!.handNumber).toBe(2);
    expect(g!.chips.reduce((a, b) => a + b, 0) + g!.pot).toBe(80);
    expect(g!.verdict).toBeUndefined();
    expect(errors).toEqual([]);
  } finally {
    await b.close();
    await a.goto("about:blank");
    connections.forEach((s) => s.destroy());
    await stop();
    start.stud = old;
  }
});
