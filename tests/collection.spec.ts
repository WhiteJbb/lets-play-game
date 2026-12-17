import { expect, test } from "@playwright/test";
import { catalog, ids } from "../shared/games.ts";

test("collection title, case rail, board category and keyboard rulebook discovery", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "TABLE No. 5", exact: true }),
  ).toBeVisible();
  const rail = page.locator(".collectionRail");
  await expect(rail.locator(".gameJacket")).toHaveCount(ids.length);
  const prev = page.getByRole("button", { name: "앞쪽 게임 보기" });
  const next = page.getByRole("button", { name: "뒤쪽 게임 보기" });
  await expect(prev).toBeDisabled();
  await page
    .locator(".clubPhoto img")
    .evaluate(async (image: HTMLImageElement) => image.decode());
  await page.screenshot({
    path: info.outputPath("title-desktop.png"),
    fullPage: true,
  });
  await next.click();
  await expect(prev).toBeEnabled();
  await expect
    .poll(() => rail.evaluate((el) => el.scrollLeft))
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: "보드", exact: true }).click();
  await expect(rail.locator(".gameJacket")).toHaveCount(
    ids.filter((id) => catalog[id].kind === "보드").length,
  );
  await expect(prev).toBeDisabled();
  const chess = rail.getByRole("button", { name: "체스 2인", exact: true });
  await chess.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "체스" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(chess).toBeFocused();
  await page
    .locator(".collection")
    .screenshot({ path: info.outputPath("board-cases.png") });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    1440,
  );
});
