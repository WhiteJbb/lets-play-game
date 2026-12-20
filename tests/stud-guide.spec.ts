import { test, expect, type Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import type { Socket } from "node:net";
import express from "express";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Stud } from "../server/stud.ts";

const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });

test("private Stud guide: two real players, current best 5, keyboard and normal/fullscreen PC", async ({
  page: a,
  browser,
}, info) => {
  const original = start.stud;
  let g!: Stud;
  start.stud = (names) => {
    g = new Stud(names);
    g.hands = [
      [12, 25, 0],
      [26, 39, 1],
    ];
    // Each street deals seat 0, then seat 1 from the end.
    g.stock = [30, 38, 16, 11, 6, 10, 3, 9];
    g.paid = [1, 1];
    g.committed = [2, 2];
    g.chips = [38, 38];
    g.pending = new Set([0, 1]);
    g.turn = 0;
    return g;
  };
  const inviteCode = randomBytes(32).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: inviteCode,
  });
  app.use(express.static("dist"));
  const sockets = new Set<Socket>();
  server.on("connection", (s) => {
    sockets.add(s);
    s.on("close", () => sockets.delete(s));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = "http://127.0.0.1:" + (server.address() as { port: number }).port;
  const b = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors: string[] = [];
  [a, b].forEach((page) => {
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
  });

  async function advanceTo(target: number) {
    while (g.street < target) await button([a, b][g.turn], "체크").click();
  }

  try {
    const register = await a.request.post(url + "/api/register", {
      headers: { Origin: url },
      data: {
        username: "stud_guide_host",
        password: "stud guide test password",
        inviteCode,
      },
    });
    expect(register.status()).toBe(201);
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

    const assist = button(a, "내 패 강조");
    const trigger = button(a, "족보 보기");
    const dialog = a.getByRole("dialog", { name: "포커 족보" });
    await expect(assist).toHaveAttribute("aria-pressed", "false");
    await assist.click();
    await expect(a.locator(".studGuideReadout")).toHaveText(
      "3장 · 족보는 5장부터",
    );
    await expect(a.locator("[data-stud-pick]")).toHaveCount(0);
    await advanceTo(4);
    await expect(a.locator(".studGuideReadout")).toHaveText(
      "4장 · 족보는 5장부터",
    );
    await advanceTo(5);
    await expect(a.locator(".studGuideReadout")).toContainText("K 원 페어");
    await expect(a.locator('[data-stud-pick="made"]')).toHaveCount(2);
    await expect(a.locator('[data-stud-pick="kicker"]')).toHaveCount(3);
    await expect(a.locator('[data-stud-pick="made"] .card').first()).toHaveCSS(
      "outline-style",
      "solid",
    );
    await expect(
      a.locator('[data-stud-pick="kicker"] .card').first(),
    ).toHaveCSS("outline-style", "dashed");
    await expect(b.locator("[data-stud-pick]")).toHaveCount(0);
    await expect(
      b.locator(".tableSeats").getByRole("img", { name: "♣K", exact: true }),
    ).toHaveCount(0);

    await advanceTo(6);
    await expect(a.locator(".studGuideReadout")).toContainText("로열 플러시");
    await advanceTo(7);
    await expect(a.locator("[data-stud-pick]")).toHaveCount(5);
    await expect(a.locator(".hand .paper:not([data-stud-pick])")).toHaveCount(
      2,
    );
    if (g.turn === 1) await button(b, "체크").click();
    expect(g.turn).toBe(0);
    // Current hand hint is local, also after refresh. No change to opponents' UI.
    await a.reload();
    await expect(assist).toHaveAttribute("aria-pressed", "true");
    await expect(button(b, "내 패 강조")).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    for (const [width, height] of [
      [1280, 720],
      [1920, 1080],
    ]) {
      await a.setViewportSize({ width, height });
      for (const fullscreen of [false, true]) {
        if (fullscreen) {
          await button(a, "전체 화면").click();
          await expect(a.locator(".roomStage")).toHaveAttribute(
            "data-fullscreen",
            "native",
          );
        }
        await trigger.focus();
        await a.keyboard.press("Enter");
        await expect(dialog).toBeVisible();
        const box = (await dialog.boundingBox())!;
        expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height).toBeLessThanOrEqual(height + 1);
        await expect(dialog.getByRole("listitem")).toHaveCount(10);
        await expect(dialog.locator('[aria-current="true"]')).toContainText(
          "로열 플러시",
        );
        const close = dialog.getByRole("button", { name: "족보 닫기" });
        await expect(close).toBeFocused();
        await a.keyboard.press("Tab");
        await expect(dialog.getByRole("region")).toBeFocused();
        await a.keyboard.press("Tab");
        await expect(close).toBeFocused();
        await a.screenshot({
          path: info.outputPath(
            `guide-${width}-${fullscreen ? "full" : "normal"}.png`,
          ),
        });
        await a.keyboard.press("Escape");
        await expect(dialog).toBeHidden();
        await expect(trigger).toBeFocused();
        await a.screenshot({
          path: info.outputPath(
            `hand-${width}-${fullscreen ? "full" : "normal"}.png`,
          ),
        });
        const hand = (await a.locator(".hand .paper").first().boundingBox())!;
        expect(hand.y + hand.height).toBeLessThanOrEqual(height + 1);
        const actions = a.locator(".play .dock button");
        if (g.turn === 0) {
          const action = (await actions.first().boundingBox())!;
          const handBottom = await a
            .locator(".hand .paper .card")
            .evaluateAll((cards) =>
              Math.max(...cards.map((c) => c.getBoundingClientRect().bottom)),
            );
          expect(action.y).toBeGreaterThanOrEqual(handBottom - 1);
          await actions.first().click({ trial: true });
          expect(action.y + action.height).toBeLessThanOrEqual(height + 1);
        }
        if (fullscreen) await button(a, "전체 화면 종료").click();
      }
    }
    await assist.click();
    await expect(a.locator("[data-stud-pick]")).toHaveCount(0);
    await expect(a.locator(".studGuideReadout")).toHaveText("7장");
    if (g.turn === 1) await button(b, "체크").click();
    await button(a, "폴드").click();
    await expect(b.getByRole("dialog", { name: "칩 정산" })).toBeVisible();
    await expect(
      b.locator(".tableSeats").getByRole("img", { name: "♣K", exact: true }),
    ).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await b.close();
    await a.goto("about:blank");
    sockets.forEach((s) => s.destroy());
    await stop();
    start.stud = original;
  }
});
