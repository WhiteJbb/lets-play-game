import {
  expect,
  type Locator,
  type Page,
  type TestInfo,
} from "@playwright/test";
/** Inspect the shown card; never enlarge/shrink it or scroll an off-screen action into view. */
export async function campaignDialogMatrix(
  page: Page,
  dialog: Locator,
  info: TestInfo,
  name: string,
  clockPaused = false,
) {
  const original = page.viewportSize()!;
  for (const [width, height] of [
    [1152, 768],
    [1280, 720],
    [1440, 900],
    [1744, 1350],
    [1920, 1080],
    [2560, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    if (clockPaused) await page.clock.runFor(32);
    await page.waitForTimeout(90);
    const m = await dialog.evaluate((d) => {
      const r = d.getBoundingClientRect();
      const scale = r.width / (d as HTMLElement).offsetWidth;
      const copy = [...d.querySelectorAll(".nightRewardEffect p")].map(
        (el) => parseFloat(getComputedStyle(el).fontSize) * scale,
      );
      return {
        copy,
        x: r.x,
        y: r.y,
        right: r.right,
        bottom: r.bottom,
        scale,
        title: [...d.querySelectorAll("h2,h3,strong")].map(
          (el) => parseFloat(getComputedStyle(el).fontSize) * scale,
        ),
        controls: [
          ...d.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
        ].map((el) => {
          const b = el.getBoundingClientRect();
          return {
            height: b.height,
            bottom: b.bottom,
            left: b.left,
            right: b.right,
            hit: el.contains(
              document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2),
            ),
          };
        }),
      };
    });
    if (await dialog.locator(".nightRewardPrint .worldSpecialArt").count())
      await expect(
        dialog.locator(".nightRewardPrint .worldSpecialArt"),
      ).toBeVisible();
    console.log(name, `${width}x${height}`, m);
    expect(m.copy.every((n) => n >= 11)).toBe(true);
    expect(m.x).toBeGreaterThanOrEqual(0);
    expect(m.y).toBeGreaterThanOrEqual(0);
    expect(m.right).toBeLessThanOrEqual(width + 1);
    expect(m.bottom).toBeLessThanOrEqual(height + 1);
    expect(
      m.controls.every(
        (c) =>
          c.height >= 40 &&
          c.bottom <= height + 1 &&
          c.left >= 0 &&
          c.right <= width + 1 &&
          c.hit,
      ),
    ).toBe(true);
    await page.screenshot({
      path: info.outputPath(`${name}-${width}x${height}.png`),
    });
  }
  await page.setViewportSize(original);
  if (clockPaused) await page.clock.runFor(32);
}
