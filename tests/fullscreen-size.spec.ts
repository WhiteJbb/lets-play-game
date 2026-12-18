import { chooseOption } from "./table-select-driver.ts";
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

const solo = "http://127.0.0.1:4318/debug";
const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const start = async (p: Page, game: string) => {
  await p.goto(solo);
  await p.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
  await chooseOption(p.getByLabel("미리볼 게임"), game);
  await btn(p, "게임 시작").click();
  await expect(p.locator(".play")).toHaveAttribute("data-game", game);
};

test("1440 and 1920 native fullscreen enlarge the actual square board and keep the toolbar usable", async ({
  browser,
}, info) => {
  const deltas: { viewport: string; normal: number; enlarged: number }[] = [];
  for (const [width, height] of [
    [1440, 900],
    [1920, 1080],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      screen: { width, height },
    });
    await start(page, "chess");
    const grid = page.getByRole("group", { name: "체스판" });
    await expect(grid).toBeVisible();
    const before = (await grid.boundingBox())!;
    const normal = await page.locator(".play").boundingBox();
    if (width === 1440)
      await grid.screenshot({ path: info.outputPath("normal-chess-grid.png") });
    await btn(page, "전체 화면").click();
    await expect(page.locator(".roomStage")).toHaveAttribute(
      "data-fullscreen",
      "native",
    );
    const focused = (await grid.boundingBox())!;
    const stage = (await page.locator(".play").boundingBox())!;
    expect(focused.width).toBeGreaterThan(before.width * 1.28);
    expect(Math.abs(focused.width - focused.height)).toBeLessThan(1);
    expect(stage.width).toBeGreaterThan(normal!.width * 1.15);
    expect(focused.y + focused.height).toBeLessThanOrEqual(height + 1);
    await expect(btn(page, "게임 방법")).toBeInViewport();
    await btn(page, "게임 방법").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await btn(page, "게임 방법 닫기").click();
    await expect(btn(page, "게임 방법")).toBeFocused();
    await page.locator('[data-square="e2"]').click();
    await page.locator('[data-square="e4"]').click();
    await expect(page.locator('[data-square="e4"] .man')).toHaveCount(1);
    await page.screenshot({
      path: info.outputPath("scaled-chess-" + width + ".png"),
    });
    if (width === 1440)
      await grid.screenshot({ path: info.outputPath("scaled-chess-grid.png") });
    await btn(page, "전체 화면 종료").click();
    await expect
      .poll(() => page.evaluate(() => document.fullscreenElement === null))
      .toBe(true);
    await expect
      .poll(async () =>
        Math.abs((await grid.boundingBox())!.width - before.width),
      )
      .toBeLessThan(1);
    deltas.push({
      viewport: width + "x" + height,
      normal: Math.round(before.width),
      enlarged: Math.round(focused.width),
    });
    await page.close();
  }
  console.log(
    "Fullscreen chess board widths (CSS px):",
    JSON.stringify(deltas),
  );
  await info.attach("actual board widths (px)", {
    body: JSON.stringify(deltas),
    contentType: "application/json",
  });
});

test("landscape and 320/390 portrait focus fallback resize within the screen with reachable controls", async ({
  browser,
}, info) => {
  for (const [width, height] of [
    [844, 390],
    [390, 844],
    [320, 640],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      hasTouch: true,
      isMobile: true,
    });
    await page.addInitScript(() => {
      Object.defineProperty(Element.prototype, "requestFullscreen", {
        configurable: true,
        value: undefined,
      });
    });
    await start(page, width > height ? "gomoku" : "yacht");
    await btn(page, "전체 화면").tap();
    const full = page.locator(".roomStage");
    await expect(full).toHaveAttribute("data-fullscreen", "focus");
    await expect(btn(page, "집중 모드 종료")).toBeInViewport();
    await expect(btn(page, "게임 방법")).toBeInViewport();
    const dimensions = await full.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return {
        rectWidth: rect.width,
        displayWidth: window.visualViewport?.width ?? innerWidth,
        contents: el.scrollWidth,
        width: el.clientWidth,
      };
    });
    expect(dimensions.rectWidth).toBeLessThanOrEqual(
      dimensions.displayWidth + 1,
    );
    expect(dimensions.contents).toBeLessThanOrEqual(dimensions.width + 1);
    if (width > height) {
      const board = (await page.locator(".woodGrid").boundingBox())!;
      expect(board.width).toBeGreaterThan(210);
      expect(Math.abs(board.width - board.height)).toBeLessThan(1);
      await page.getByRole("button", { name: "8열 8행", exact: true }).tap();
      await expect(page.locator(".woodGrid [data-hit=true] .dark")).toHaveCount(
        1,
      );
    } else {
      await expect(btn(page, "주사위 굴리기")).toBeInViewport();
      await btn(page, "주사위 굴리기").tap();
      await expect(page.locator(".fieldTop")).toContainText("2회 남음");
      const score = page.getByRole("button", { name: /^자유 선택 .*점$/ });
      await score.tap();
      await expect(page.locator(".sheet td button")).toHaveCount(0);
    }
    await btn(page, "게임 방법").tap();
    await expect(page.getByRole("dialog")).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(full).toHaveAttribute("data-fullscreen", "focus");
    await page.screenshot({
      path: info.outputPath("scaled-focus-" + width + ".png"),
    });
    await btn(page, "집중 모드 종료").tap();
    await expect(full).toHaveAttribute("data-fullscreen", "normal");
    await page.close();
  }
});
