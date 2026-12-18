import { chooseOption } from "./table-select-driver.ts";
import { expect, test } from "@playwright/test";
import { ids } from "../shared/games.ts";

const solo = "http://127.0.0.1:4318/debug";
const untouched = new Set(["world-trip", "journey"]);

for (const width of [1440, 390]) {
  test(`original playable raster stages are scoped to the active game at ${width}px`, async ({
    page,
  }, info) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    const paths = new Set<string>();
    const loaded = new Set<string>();
    const stageFile = (path: string) => /\/stage-[^/]+\.webp$/.test(path);
    page.on("request", (request) => {
      const path = new URL(request.url()).pathname;
      if (stageFile(path)) paths.add(path);
    });
    page.on("response", (response) => {
      const path = new URL(response.url()).pathname;
      if (stageFile(path) && response.ok()) loaded.add(path);
    });
    await page.goto("/");
    await expect(page.locator(".collectionRail")).toBeVisible();
    expect(paths.size).toBe(0);
    await page.goto(solo);
    const chooser = page.getByLabel("미리볼 게임");
    await expect(chooser).toBeVisible();
    expect(paths.size).toBe(0);
    // Inspect unchanged campaign art before any of the new raster requests.
    const games = [
      ...ids.filter((id) => untouched.has(id)),
      ...ids.filter((id) => !untouched.has(id)),
    ];
    const registered = new Set<string>();
    for (const id of games) {
      const last = new Set(paths);
      await chooseOption(chooser, id);
      await page
        .getByRole("button", { name: "게임 시작", exact: true })
        .click();
      const game = page.locator(
        id === "journey"
          ? ".journeyCityTable"
          : id === "world-trip"
            ? ".nightMarketTable"
            : `.play[data-game="${id}"]`,
      );
      await expect(game).toBeVisible();
      const painted = async () =>
        game.evaluate((node) => {
          const card = node.querySelector(".cardCourt");
          const surface = card ?? node.querySelector(".felt > .tableBody");
          return surface
            ? {
                layer: getComputedStyle(surface, "::before").backgroundImage,
                portrait: getComputedStyle(surface, "::before")
                  .backgroundPosition,
                input: getComputedStyle(surface, "::before").pointerEvents,
                source: getComputedStyle(node)
                  .getPropertyValue("--stage-photo")
                  .trim(),
              }
            : undefined;
        });
      if (untouched.has(id)) {
        if (id === "journey")
          await expect(game.locator(".journeyMapViewport")).toBeVisible();
        expect((await painted())?.source).toBe("");
        expect([...paths]).toEqual([...last]);
      } else {
        // Child board/style chunks are allowed to load after the outer table.
        await expect
          .poll(async () => (await painted())?.source)
          .toMatch(/stage-.*\.webp/);
        const spec = (await painted())!;
        const image = spec.source.match(/url\(["']?([^"')]+)["']?\)/)?.[1];
        expect(image).toBeTruthy();
        const path = new URL(image!, page.url()).pathname;
        expect(stageFile(path)).toBe(true);
        expect(spec.layer).toContain(path);
        expect(spec.portrait).not.toBe("");
        expect(spec.input).toBe("none");
        await expect.poll(() => paths.has(path) && loaded.has(path)).toBe(true);
        // Rail, board and tray textures can reuse the same image family, but
        // never fetch a texture absent from the current table's painted DOM.
        const used = await game.evaluate((node) =>
          [node, ...node.querySelectorAll("*")].flatMap((part) =>
            [undefined, "::before", "::after"].flatMap((pseudo) =>
              Array.from(
                getComputedStyle(part, pseudo).backgroundImage.matchAll(
                  /url\(["']?([^"')]+)["']?\)/g,
                ),
                (entry) => new URL(entry[1]).pathname,
              ),
            ),
          ),
        );
        const unrelated = [...paths].filter(
          (next) => !last.has(next) && !used.includes(next),
        );
        expect(unrelated).toEqual([]);
        registered.add(path);
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await game.screenshot({
        path: info.outputPath(`stage-${id}-${width}.png`),
      });
    }
    expect(registered.size).toBeGreaterThanOrEqual(10);
  });
}

test("forced colors ignores decorative backgrounds but keeps game controls usable", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto(solo);
  const chooser = page.getByLabel("미리볼 게임");
  for (const [id, box] of [
    ["one", ".cardCourt"],
    ["yut", ".felt > .tableBody"],
  ] as const) {
    await chooseOption(chooser, id);
    await page.getByRole("button", { name: "게임 시작", exact: true }).click();
    await expect
      .poll(() =>
        page
          .locator(box)
          .evaluate(
            (node) => getComputedStyle(node, "::before").backgroundImage,
          ),
      )
      .toBe("none");
    await expect(
      page.getByRole("button", { name: "게임 방법", exact: true }),
    ).toBeEnabled();
  }
});
