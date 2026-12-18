import { chooseOption } from "./table-select-driver.ts";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { foley } from "../web/foley-atlas.ts";

const preview = "http://127.0.0.1:4318/debug";
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

test("320px Yacht keeps score reachable without leaving the shared table", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto(preview);
  await page.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
  await button(page, "게임 시작").click();
  const toolbar = page.getByRole("group", { name: "테이블 도구" });
  await expect(
    toolbar.getByRole("button", { name: "게임 방법" }),
  ).toBeVisible();
  await expect(
    toolbar.getByRole("button", { name: "전체 화면" }),
  ).toBeVisible();
  await expect(page.locator(".fieldTop").getByText("내 차례")).toBeVisible();
  await button(page, "주사위 굴리기").click();
  await page.locator(".yachtDieControl").first().click();
  await expect(page.locator(".yachtDieControl").first()).toHaveAttribute(
    "data-kept",
    "true",
  );
  const sheet = page.locator(".sheetHead");
  await sheet.click();
  await expect(sheet).toHaveAttribute("aria-expanded", "false");
  await button(page, "점수 기록").click();
  await expect(sheet).toBeFocused();
  await expect(sheet).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator(".yachtDieControl").first()).toHaveAttribute(
    "data-kept",
    "true",
  );
  await page.getByRole("button", { name: /^자유 선택 [1-9]/ }).click();
  await expect(page.locator(".fieldTop")).toContainText("망고 님 차례");
  await expect(page.locator(".matchNote")).toContainText("자유 선택에");
  await expect(button(page, "점수 기록")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page
    .locator(".play")
    .screenshot({ path: info.outputPath("yacht-320.png") });
});

test("threefold chess draw reads from the actual match and plays its distinct opt-in cue once", async ({
  page,
}, info) => {
  const drawTakes = foley["finish-draw"].map(([offset]) => offset);
  const endings = [
    ...foley.finish,
    ...foley["finish-draw"],
    ...foley["finish-loss"],
  ].map(([offset]) => offset);
  await page.addInitScript((endings: number[]) => {
    const offsets: number[] = [];
    Object.assign(window, { endChimes: offsets });
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (typeof args[1] === "number" && endings.includes(args[1]))
        offsets.push(args[1]);
      return start.apply(this, args);
    };
  }, endings);
  const chimes = () =>
    page.evaluate(
      () => (window as Window & { endChimes?: number[] }).endChimes,
    );
  await page.goto(preview);
  await page.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
  await chooseOption(page.getByLabel("미리볼 게임"), "chess");
  await button(page, "게임 시작").click();
  const response = page.waitForResponse((r) =>
    r.url().includes("table-foley.mp3"),
  );
  await button(page, "효과음 켜기").click();
  expect((await response).ok()).toBeTruthy();
  const seat = page.getByRole("group", { name: "조작할 좌석" });
  // Two repetitions bring the same initial board back a third time.
  for (const [a, b, by] of [
    ["g1", "f3", /^민트/],
    ["g8", "f6", /^망고/],
    ["f3", "g1", /^민트/],
    ["f6", "g8", /^망고/],
    ["g1", "f3", /^민트/],
    ["g8", "f6", /^망고/],
    ["f3", "g1", /^민트/],
    ["f6", "g8", /^망고/],
  ] as const) {
    await seat.getByRole("button", { name: by }).click();
    await page.locator('[data-square="' + a + '"]').click();
    await page.locator('[data-square="' + b + '"]').click();
  }
  const result = page.getByRole("region", { name: "게임 결과" });
  await expect(result).toHaveAttribute("data-outcome", "draw");
  await expect(result.getByRole("heading", { name: "무승부" })).toBeVisible();
  await expect.poll(async () => (await chimes())?.length).toBe(1);
  const heard = (await chimes())!;
  expect(drawTakes).toContain(heard[0]);
  await expect(result).toHaveCSS("animation-name", "none");
  await page.getByRole("button", { name: "마지막 판 보기" }).click();
  await expect(page.locator(".felt")).toBeFocused();
  await page.getByRole("button", { name: "결과 자세히 보기" }).click();
  await expect(result.getByRole("heading", { name: "무승부" })).toBeVisible();
  await result.screenshot({ path: info.outputPath("chess-draw.png") });
  expect(await chimes()).toEqual(heard);
});
