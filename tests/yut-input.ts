import { expect, type Page } from "@playwright/test";

export async function swipeYut(page: Page) {
  const tray = page.getByRole("button", { name: "윷 던지기", exact: true });
  await expect(tray).toBeEnabled();
  await tray.scrollIntoViewIfNeeded();
  const bounds = (await tray.boundingBox())!;
  const x = bounds.x + bounds.width * 0.5;
  const y = bounds.y + bounds.height * 0.7;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 75, { steps: 6 });
  await page.mouse.up();
}
