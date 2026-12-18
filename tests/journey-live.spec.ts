import { chooseOption } from "./table-select-driver.ts";
import { memberName } from "./fixtures/nickname.ts";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import express from "express";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Journey } from "../server/journey.ts";

const bt = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });

test("journey live: two starting paths, authoritative pay, a replay-safe event and complete ten-year finish", async ({
  page: a,
  browser,
}, info) => {
  const original = start.journey;
  start.journey = (names) => new Journey(names, () => 4);
  const inviteCode = randomBytes(32).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: inviteCode,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr !== "object") throw Error("fixture listen");
  const url = `http://127.0.0.1:${addr.port}`;
  const b = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  await a.setViewportSize({ width: 1440, height: 900 });
  const show = async (p: Page, file: string) =>
    p.locator(".play").screenshot({ path: info.outputPath(file) });
  try {
    const response = await a.request.post(url + "/api/register", {
      headers: { Origin: url },
      data: {
        username: "journey_fixture",
        password: "journey preview account",
        inviteCode,
      },
    });
    expect(response.status()).toBe(201);
    await a.goto(url);
    await bt(a, "인생 여정 2–6인").click();
    const invite = a.getByRole("dialog", { name: "인생 여정" });
    await memberName(a, "솔");
    await invite
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await expect(a.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
    await b.goto(url + "?room=" + (await a.locator(".copy b").textContent()));
    await b.getByLabel("닉네임").fill("별");
    await bt(b, "입장하기").tap();
    await bt(a, "게임 시작").click();
    await expect(a.locator(".journeyBoard")).toBeVisible();
    await expect(bt(a, "공부하고 일 시작")).toHaveAccessibleDescription(
      /첫 2년은 급여 없음/,
    );
    await expect(a.locator(".mileLocation")).toContainText("내 위치");
    await show(a, "journey-start-1440.png");
    await bt(a, "공부하고 일 시작").click();
    await bt(a, "길 룰렛 돌리기").click();
    await expect(a.getByRole("img", { name: "룰렛 결과 4칸" })).toBeVisible();
    await expect(a.getByText("배우는 해", { exact: false })).toBeVisible();
    await expect(b.locator(".mileOptions button")).toHaveCount(0);
    await a.reload();
    await expect(bt(a, "바닷가에서 하루 보내기")).toBeEnabled();
    await bt(a, "바닷가에서 하루 보내기").click();
    await bt(b, "바로 일 시작").tap();
    const browse = b
      .getByRole("group", { name: "지도의 구간" })
      .getByRole("button")
      .last();
    await browse.tap();
    await expect(browse).toHaveAttribute("aria-pressed", "true");
    await bt(b, "길 룰렛 돌리기").tap();
    await expect(browse).toHaveAttribute("aria-pressed", "true");
    await expect(b.locator(".mileLocation")).toContainText("4번째 정류장");
    await bt(b, "진행 위치 따라가기").tap();
    await expect(b.locator('[data-mile-tab="0"]')).toBeFocused();
    await expect(browse).toHaveAttribute("aria-pressed", "false");
    await expect(b.locator('[data-motion-square="journey-4"]')).toHaveAttribute(
      "data-current",
      "true",
    );
    await expect(
      b.getByText("별 님 · 4칸 · 자금 +4", { exact: true }),
    ).toBeVisible();
    await show(b, "journey-choice-390.png");
    await bt(b, "친구와 동네 한 바퀴").tap();
    for (let year = 2; year <= 10; year++) {
      for (const p of [a, b]) {
        await expect(p.locator(".mileYear")).toHaveAttribute(
          "aria-label",
          `${year}년차, 총 10년`,
        );
        await bt(p, "길 룰렛 돌리기").click();
        if (year === 3 && p === a)
          await expect(
            p.getByText("솔 님 · 4칸 · 자금 +5", { exact: true }),
          ).toBeVisible();
        await p.locator(".mileOptions button:enabled").first().click();
      }
    }
    for (const p of [a, b]) {
      await expect(p.getByRole("region", { name: "게임 결과" })).toBeVisible();
      await expect(p.locator(".journeyBoard")).toHaveAttribute(
        "data-phase",
        "finish",
      );
    }
    await expect(a.getByRole("region", { name: "게임 결과" })).toContainText(
      /열 해의 최종 기록/,
    );
    await b.setViewportSize({ width: 320, height: 740 });
    expect(await b.evaluate(() => document.documentElement.scrollWidth)).toBe(
      320,
    );
    await show(b, "journey-result-320.png");
    await bt(a, "다시 하기").click();
    await expect(bt(a, "공부하고 일 시작")).toBeEnabled();
  } finally {
    start.journey = original;
    await b.close();
    stop();
    server.close();
  }
});

test("Journey v2 solo: six seats and a 320px gamebook; loads the city only after entry", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 740 });
  const chunks: string[] = [];
  page.on("request", (r) => {
    if (/journey-city-session|journey-city-renderer/.test(r.url()))
      chunks.push(r.url());
  });
  await page.goto("http://127.0.0.1:4318/debug");
  expect(chunks).toEqual([]);
  await chooseOption(page.getByLabel("미리볼 게임"), "journey");
  await chooseOption(page.getByLabel("플레이 인원"), "6");
  await bt(page, "게임 시작").click();
  await expect(page.locator(".journeyCityTable")).toBeVisible();
  await expect(page.locator(".journeyPlayers li")).toHaveCount(6);
  await bt(page, "게임 방법").click();
  const rule = page.getByRole("dialog");
  await expect(rule.getByText(/2~6명이 각자 현금/)).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator('[data-journey-choice="journeyPath:A"]').click();
  await bt(page, "빠른 진행").click();
  await bt(page, "결과까지 진행").click();
  await expect(page.getByRole("dialog", { name: "은퇴 정산" })).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "최종 순위" }).getByRole("button"),
  ).toHaveCount(6);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page
    .getByRole("dialog", { name: "은퇴 정산" })
    .screenshot({ path: info.outputPath("journey-six-320.png") });
});
