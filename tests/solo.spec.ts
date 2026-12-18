import { chooseOption } from "./table-select-driver.ts";
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ids, catalog } from "../shared/games.ts";

const solo = "http://127.0.0.1:4318/debug";
const button = (p: Page, name: string | RegExp) =>
  p.getByRole("button", { name, exact: typeof name === "string" });
const widthFits = async (p: Page) =>
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);

test("solo: real turns, bots, result screen and all games, with no room or account traffic", async ({
  page,
}, info) => {
  const gameTraffic: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (r) => {
    if (/\/(?:api|socket\.io)\//.test(new URL(r.url()).pathname))
      gameTraffic.push(r.url());
  });
  page.on("websocket", (ws) => {
    if (ws.url().includes("/socket.io/")) gameTraffic.push(ws.url());
  });
  await page.goto(solo);
  await expect(
    page.getByRole("heading", { name: "혼자 플레이 미리보기" }),
  ).toBeVisible();
  await expect(button(page, "초대 링크 복사")).toHaveCount(0);
  await page.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
  await button(page, "게임 시작").click();
  await button(page, "주사위 굴리기").click();
  await button(page, /^자유 선택 .*점$/).click();
  await expect(button(page, "망고 · 차례")).toBeVisible();
  await expect(button(page, "주사위 굴리기")).toHaveCount(0);
  await page.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).check();
  await expect(page.locator(".fieldTop")).toContainText("2 / 12");
  await widthFits(page);
  await page.screenshot({ path: info.outputPath("solo-desktop.png") });
  await button(page, "결과까지 진행").click();
  await expect(page.locator(".winner")).toContainText(/승리|무승부/);
  await page.keyboard.press("Escape");
  for (const id of ids.filter((id) => id !== "yacht")) {
    await chooseOption(page.getByLabel("미리볼 게임"), id);
    await expect(page.locator(".roomTitle")).toContainText(catalog[id].name);
    if (id === "liar") await chooseOption(page.getByLabel("플레이 인원"), "6");
    if (id === "hearts")
      await expect(page.getByLabel("플레이 인원")).toHaveText("4명");
    await button(page, "게임 시작").click();
    await expect(
      page.locator(
        id === "world-trip"
          ? ".nightMarketTable"
          : id === "journey"
            ? ".journeyCityTable"
            : ".fieldTop",
      ),
    ).toBeVisible();
    const result =
      id === "world-trip"
        ? page.getByRole("region", { name: "세계일주 최종 정산" })
        : id === "journey"
          ? page.getByRole("dialog", { name: "은퇴 정산" })
          : page.locator(".winner");
    if (!(await result.count())) await button(page, "결과까지 진행").click();
    await expect(result).toBeVisible();
    await page.keyboard.press("Escape");
  }
  expect(gameTraffic).toEqual([]);
  expect(errors).toEqual([]);
});

test("solo: mobile player switch reveals only that seat's private cards; production rejects the route", async ({
  browser,
  request,
}, info) => {
  expect((await request.get("/debug")).status()).toBe(404);
  const production = await request.get("/");
  expect(production.ok()).toBe(true);
  const source = [
    ...(await production.text()).matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g),
  ].map((m) => m[1]);
  expect(source.length).toBeGreaterThan(0);
  for (const file of source)
    expect(await (await request.get(file)).text()).not.toMatch(
      /혼자 플레이 미리보기|debug-[^.]+\.js/,
    );

  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    await phone.goto(solo);
    await phone
      .getByRole("checkbox", { name: "다른 좌석 자동 진행" })
      .uncheck();
    await chooseOption(phone.getByLabel("미리볼 게임"), "stud");
    await button(phone, "게임 시작").click();
    const hand = phone.locator(".hand button.paper");
    const opponent = phone.locator(".stud [aria-label='뒷면']");
    await expect(hand).toHaveCount(3);
    const first = await hand.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("aria-label")),
    );
    const hiddenLabel = "뒷면";
    await expect(phone.locator(".stud .card").first()).toHaveAttribute(
      "aria-label",
      hiddenLabel,
    );
    const feature = phone.getByRole("group", { name: "조작할 좌석" });
    await feature.getByRole("button", { name: /^망고/ }).click();
    await expect(hand).toHaveCount(3);
    const second = await hand.evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("aria-label")),
    );
    expect(second).not.toEqual(first);
    expect(
      await phone.locator(".stud .card").nth(0).getAttribute("aria-label"),
    ).toBe(hiddenLabel);
    expect(
      await phone.locator(".stud .card").nth(1).getAttribute("aria-label"),
    ).toBe(hiddenLabel);
    expect(
      await phone.locator(".stud .card").nth(2).getAttribute("aria-label"),
    ).not.toBe(hiddenLabel);
    await expect(opponent).toHaveCount(2);
    await widthFits(phone);
    await phone.screenshot({
      path: info.outputPath("solo-phone.png"),
      fullPage: true,
    });
    await phone.reload();
    await expect(phone.getByLabel("미리볼 게임")).toContainText(catalog.yacht.name);
    await expect(button(phone, "게임 시작")).toBeVisible();
  } finally {
    await phone.close();
  }
});
