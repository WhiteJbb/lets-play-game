import { chooseOption } from "./table-select-driver.ts";
import { expect, test } from "@playwright/test";

for (const width of [1440, 320]) {
  test(`Stud clay chips follow the actual pot at ${width}px`, async ({
    browser,
  }, info) => {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      isMobile: width === 320,
      hasTouch: width === 320,
      reducedMotion: width === 320 ? "reduce" : "no-preference",
    });
    try {
      await page.goto("http://127.0.0.1:4318/debug");
      await page
        .getByRole("checkbox", { name: "다른 좌석 자동 진행" })
        .uncheck();
      await chooseOption(page.getByLabel("미리볼 게임"), "stud");
      await page
        .getByRole("button", { name: "게임 시작", exact: true })
        .click();
      const scene = page.locator(".studScene");
      const count = scene.locator(".studLedger strong");
      const initialPot = Number((await count.innerText()).match(/\d+/)![0]);
      await expect(scene.locator(".studClayDrop")).toHaveCount(0);
      await page
        .getByRole("group", { name: "조작할 좌석" })
        .getByRole("button", { name: /차례$/ })
        .click();
      await page.getByRole("button", { name: /레이즈.*2칩/ }).click();
      await expect(count).toHaveText(`${initialPot + 2}칩`);
      await expect(scene.locator(".studClayDrop")).toHaveCSS(
        "animation-name",
        width === 320 ? "none" : "stud-clay-seats",
      );
      await expect(scene.locator("[data-clay-chip]").first()).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.locator(".play").screenshot({
        path: info.outputPath(`stud-clay-${width}.png`),
        animations: "disabled",
      });
      await page
        .getByRole("group", { name: "조작할 좌석" })
        .getByRole("button", { name: /차례$/ })
        .click();
      await page.getByRole("button", { name: "폴드", exact: true }).click();
      await expect(scene.locator(".studClay")).toHaveAttribute(
        "data-empty",
        "true",
      );
      await expect(scene.locator("[data-clay-chip]")).toHaveCount(0);
      await expect(scene.locator(".studClayDrop")).toHaveCount(0);
    } finally {
      await page.close();
    }
  });
}
