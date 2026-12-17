import { expect, test } from "@playwright/test";
import { catalog, ids } from "../shared/games.ts";
import { editionPace } from "../web/edition-pace.ts";

for (const [width, height, columns] of [
  [1280, 720, 5],
  [1440, 900, 6],
]) {
  test(`all-view reveals the full collection at ${width}×${height}`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const shelf = page.getByRole("region", { name: "게임 고르기" });
    const rail = shelf.locator(".collectionRail");
    const open = shelf.getByRole("button", { name: "전체 보기", exact: true });
    const collapse = shelf.getByRole("button", {
      name: "선반 보기",
      exact: true,
    });
    const next = shelf.getByRole("button", { name: "다음 게임 보기" });
    const board = shelf.getByRole("button", { name: "보드", exact: true });

    await expect(open).toBeInViewport();
    await expect(open).toHaveAttribute("aria-expanded", "false");
    await expect(rail.locator(".collectionEdition")).toHaveCount(ids.length);
    await expect(
      rail.locator('[data-game="blackjack"] .editionPace'),
    ).toHaveText("짧게");

    await next.click();
    await expect
      .poll(() => rail.evaluate((n) => n.scrollLeft))
      .toBeGreaterThan(0);
    const previouslyScrolled = await rail.evaluate((n) => n.scrollLeft);
    await open.focus();
    await page.keyboard.press("Space");
    await expect(collapse).toBeFocused();
    await expect(collapse).toHaveAttribute("aria-expanded", "true");
    await expect(next).toHaveCount(0);
    await expect
      .poll(() =>
        rail.evaluate(
          (n) => getComputedStyle(n).gridTemplateColumns.split(" ").length,
        ),
      )
      .toBe(columns);
    expect(await rail.evaluate((n) => n.scrollWidth)).toBeLessThanOrEqual(
      await rail.evaluate((n) => n.clientWidth),
    );
    await page.keyboard.press("Space");
    await expect(open).toBeFocused();
    await expect
      .poll(() => rail.evaluate((n) => n.scrollLeft))
      .toBe(previouslyScrolled);

    await board.click();
    await open.click();
    await expect(board).toHaveAttribute("aria-pressed", "true");
    await expect(rail.locator(".collectionEdition")).toHaveCount(
      ids.filter((id) => catalog[id].kind === "보드").length,
    );
    const journey = rail.getByRole("button", {
      name: "인생 여정 2–5인",
      exact: true,
    });
    await expect(journey).toHaveAccessibleDescription("길게");
    await journey.focus();
    await page.keyboard.press("Enter");
    const detail = page.getByRole("dialog", { name: "인생 여정", exact: true });
    await expect(detail.locator(".entryGamePace")).toContainText("길게");
    await expect(detail.locator(".entryGamePace")).not.toContainText("분");
    await page.keyboard.press("Escape");
    await expect(journey).toBeFocused();

    await shelf.getByRole("button", { name: "전체", exact: true }).click();
    await expect(rail.locator(".collectionEdition")).toHaveCount(ids.length);
    for (const game of ids) {
      const card = rail.locator('.collectionEdition[data-game="' + game + '"]');
      await expect(card.locator(".editionPace")).toHaveText(
        editionPace(game).label,
      );
      await card.locator(".gameJacket").scrollIntoViewIfNeeded();
      await expect(
        card.locator('.jacketPhoto[data-ready="true"]'),
      ).toBeVisible();
    }
    await shelf.screenshot({
      path: info.outputPath(`collection-all-${width}.png`),
      animations: "disabled",
      timeout: 20000,
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
  });
}

test("320px collection keeps the toggle, two columns, and category visible", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");
  const shelf = page.getByRole("region", { name: "게임 고르기" });
  const dice = shelf.getByRole("button", { name: "주사위", exact: true });
  await dice.click();
  await shelf.getByRole("button", { name: "전체 보기", exact: true }).click();
  await expect(dice).toHaveAttribute("aria-pressed", "true");
  const rail = shelf.locator(".collectionRail");
  await expect(rail.locator(".collectionEdition")).toHaveCount(2);
  await expect
    .poll(() =>
      rail.evaluate(
        (n) => getComputedStyle(n).gridTemplateColumns.split(" ").length,
      ),
    )
    .toBe(2);
  await expect(rail.locator('.jacketPhoto[data-ready="true"]')).toHaveCount(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await shelf.screenshot({
    path: info.outputPath("collection-dice-320.png"),
    animations: "disabled",
    timeout: 20000,
  });
});
