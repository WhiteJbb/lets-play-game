import { expect, test } from "@playwright/test";
import { catalog, ids } from "../shared/games.ts";

for (const width of [1440, 390]) {
  test(`all game editions load original photos on demand at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    const requested = new Set<string>();
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (/\/assets\/(?:cover-.*|journey-start[^/]*)\.webp$/.test(path))
        requested.add(path);
    });
    await page.goto("/");
    await expect(page.getByText("연결됨", { exact: true })).toBeVisible();
    const shelf = page.locator(".collectionRail");
    const hero = page.locator(".clubPhoto img");
    await expect(hero).toBeVisible();
    await hero.evaluate(async (img: HTMLImageElement) => img.decode());
    const first = shelf.locator('.gameJacket[data-game="yacht"]');
    await first.scrollIntoViewIfNeeded();
    await expect(first.locator(".jacketPhoto")).toHaveAttribute(
      "data-ready",
      "true",
    );
    expect(requested.size).toBeLessThanOrEqual(width === 390 ? 3 : 6);
    expect(
      [...requested].some((name) =>
        /cover-(chess|yut|janggi|oldmaid)/.test(name),
      ),
    ).toBe(false);

    const photos = new Set<string>();
    for (const id of ids) {
      const cover = shelf.locator(`.gameJacket[data-game="${id}"]`);
      await cover.scrollIntoViewIfNeeded();
      const photo = cover.locator(".jacketPhoto");
      await expect(photo).toHaveAttribute("data-ready", "true");
      await expect(photo).toHaveAttribute("alt", "");
      expect(
        await photo.evaluate((img: HTMLImageElement) => img.naturalWidth),
      ).toBeGreaterThan(230);
      photos.add((await photo.getAttribute("src"))!);
    }
    expect(photos.size).toBe(ids.length);
    expect(requested.size).toBe(ids.length);

    for (const id of ids) {
      const cover = shelf.locator(
        `.collectionEdition:has(.gameJacket[data-game="${id}"])`,
      );
      if (id === "world-trip" || id === "journey") {
        const title = cover.locator(".editionCaption strong");
        await expect(title).toHaveText(catalog[id].name);
        await expect(title).toHaveCSS("font-family", /"T5 Print KR"/);
        expect(
          await title.evaluate(async (el) =>
            (
              await document.fonts.load(
                '700 16px "T5 Print KR"',
                el.textContent!,
              )
            ).some(
              (font) =>
                font.family === "T5 Print KR" && font.status === "loaded",
            ),
          ),
        ).toBe(true);
      }
      await cover.locator("button.tile").click();
      const dialog = page.getByRole("dialog", {
        name: catalog[id].name,
        exact: true,
      });
      const photo = dialog.locator(
        `.gameJacket[data-game="${id}"] .jacketPhoto`,
      );
      await expect(photo).toHaveAttribute("data-ready", "true");
      expect(photos.has((await photo.getAttribute("src"))!)).toBe(true);
      if (id === "janggi" || id === "world-trip" || id === "journey")
        await dialog.screenshot({
          path: info.outputPath(`edition-${id}-${width}.png`),
        });
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  });
}
