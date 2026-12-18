import { chooseOption } from "./table-select-driver.ts";
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

const preview = "http://127.0.0.1:4318/debug";
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const box = async (el: Locator) => {
  await expect(el).toBeVisible();
  return (await el.boundingBox())!;
};
async function start(p: Page, game: string) {
  await p.goto(preview);
  await p.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
  await chooseOption(p.getByLabel("미리볼 게임"), game);
  await button(p, "게임 시작").click();
  await expect(p.locator(".play")).toHaveAttribute("data-game", game);
}
async function fullscreen(p: Page, mode: string) {
  await button(p, "전체 화면").click();
  await expect(p.locator(".roomStage")).toHaveAttribute(
    "data-fullscreen",
    mode,
  );
  await p.evaluate(
    () =>
      new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => r())),
      ),
  );
}
async function fits(p: Page) {
  expect(
    await p
      .locator(".roomStage")
      .evaluate((s) => s.scrollWidth <= s.clientWidth + 1),
  ).toBe(true);
}

test("desktop fullscreen enlarges the objects and places chess captures beside an undistorted board", async ({
  browser,
}, info) => {
  const results = [];
  for (const [w, h] of [
    [1440, 900],
    [1920, 1080],
    [2560, 1080],
  ]) {
    const p = await browser.newPage({
      viewport: { width: w, height: h },
      screen: { width: w, height: h },
    });
    try {
      await start(p, "chess");
      const board = p.getByRole("group", { name: "체스판" });
      const pawn = p.locator('[data-square="e2"] .man');
      const a = await box(board);
      const stone = await box(pawn);
      await fullscreen(p, "native");
      const shell = await box(p.locator(".roomStage"));
      const played = await box(p.locator(".play"));
      const b = await box(board);
      const piece = await box(pawn);
      const captures = await box(p.locator(".duelTaken"));
      expect(shell.width).toBe(w);
      expect(played.width).toBeGreaterThanOrEqual(w * 0.95);
      expect(played.y + played.height).toBeLessThanOrEqual(h + 1);
      expect(Math.abs(b.width - b.height)).toBeLessThanOrEqual(1);
      expect(b.width).toBeGreaterThanOrEqual(h * 0.8);
      expect(b.y + b.height).toBeLessThanOrEqual(h);
      expect(captures.x).toBeGreaterThanOrEqual(b.x + b.width);
      expect(piece.width).toBeGreaterThan(stone.width * 1.3);
      await fits(p);
      await p.locator('[data-square="e2"]').click();
      await p.locator('[data-square="e4"]').click();
      await expect(p.locator('[data-square="e4"] .man')).toHaveCount(1);
      await p.screenshot({
        path: info.outputPath("chess-" + w + "x" + h + ".png"),
      });
      results.push({
        viewport: [w, h],
        board: [a.width, b.width],
        piece: [stone.width, piece.width],
      });
    } finally {
      await p.close();
    }
  }
  console.log("fullscreen chess (normal -> full):", JSON.stringify(results));

  const p = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
    screen: { width: 1920, height: 1080 },
  });
  try {
    await start(p, "stud");
    const hand = p.locator(".hand .card").first();
    const publicCard = p
      .locator(".tableSeats .publicHand .card[data-rank]")
      .first();
    const chips = p.locator(".studTray [data-clay-chip]").first();
    const before = await Promise.all([box(hand), box(publicCard), box(chips)]);
    await fullscreen(p, "native");
    const after = await Promise.all([box(hand), box(publicCard), box(chips)]);
    for (const [i, label] of [
      "hand",
      "public cards",
      "table chips",
    ].entries()) {
      expect(after[i].width, label).toBeGreaterThan(before[i].width * 1.17);
      expect(after[i].y + after[i].height, label).toBeLessThanOrEqual(1080);
    }
    await fits(p);
    await expect(button(p, "게임 방법")).toBeInViewport();
    await p.screenshot({ path: info.outputPath("stud-full-1920.png") });
    console.log(
      "fullscreen stud (normal -> full):",
      JSON.stringify(after.map((a, i) => [before[i].width, a.width])),
    );
  } finally {
    await p.close();
  }
});

test("ultrawide Yacht enlarges the dice and score type; short touch screens reach the real pieces and actions", async ({
  browser,
}, info) => {
  const wide = await browser.newPage({
    viewport: { width: 2560, height: 1080 },
    screen: { width: 2560, height: 1080 },
  });
  try {
    await start(wide, "yacht");
    await button(wide, "주사위 굴리기").click();
    const station = wide.locator(".yachtStation");
    const die = wide.locator(".yachtDieControl .diceToken").first();
    const score = wide.locator(".sheet table");
    const font = () =>
      score
        .locator("th")
        .first()
        .evaluate((n) => parseFloat(getComputedStyle(n).fontSize));
    const prior = [await box(station), await box(die), await font()] as const;
    await fullscreen(wide, "native");
    const tray = await box(station),
      mesh = await box(die),
      sheet = await box(score);
    expect(tray.width).toBeGreaterThan(prior[0].width * 1.4);
    expect(mesh.width).toBeGreaterThan(prior[1].width * 1.35);
    expect(Math.abs(mesh.width - mesh.height)).toBeLessThanOrEqual(1);
    expect(await font()).toBeGreaterThan(prior[2]);
    expect(sheet.x).toBeGreaterThan(tray.x + tray.width);
    await expect(button(wide, "다시 굴리기")).toBeInViewport();
    await fits(wide);
    await wide.screenshot({ path: info.outputPath("yacht-full-2560.png") });
    console.log(
      "fullscreen Yacht (normal -> full):",
      JSON.stringify({
        tray: [prior[0].width, tray.width],
        die: [prior[1].width, mesh.width],
        scoreFont: [prior[2], await font()],
      }),
    );
  } finally {
    await wide.close();
  }

  for (const [width, height] of [
    [390, 844],
    [844, 390],
  ]) {
    const p = await browser.newPage({
      viewport: { width, height },
      isMobile: true,
      hasTouch: true,
    });
    await p.addInitScript(() =>
      Object.defineProperty(Element.prototype, "requestFullscreen", {
        configurable: true,
        value: undefined,
      }),
    );
    try {
      await start(p, "one");
      await fullscreen(p, "focus");
      const hand = p.locator(".hand .paper").last();
      const stock = button(p, "한 장 뽑기");
      await expect(hand).toBeInViewport();
      await expect(stock).toBeInViewport();
      await fits(p);
      await p.screenshot({
        path: info.outputPath("one-focus-" + width + "x" + height + ".png"),
      });
      await stock.tap();
      await expect(p.locator(".hand .paper")).toHaveCount(8);
      await start(p, "yacht");
      await fullscreen(p, "focus");
      await button(p, "주사위 굴리기").tap();
      await expect(p.locator(".yachtDieControl").last()).toBeInViewport();
      await expect(button(p, "다시 굴리기")).toBeInViewport();
      await fits(p);
      await p.getByRole("button", { name: /^자유 선택 [0-9]+점$/ }).tap();
      await expect(p.locator(".sheet td button")).toHaveCount(0);
    } finally {
      await p.close();
    }
  }
});
