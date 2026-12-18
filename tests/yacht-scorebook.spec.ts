import { chooseOption } from "./table-select-driver.ts";
import { expect, test } from "@playwright/test";

test("six-seat scorebook scrolls within a 320px page with sticky labels and real controls", async ({
  browser,
}, info) => {
  const page = await browser.newPage({
    viewport: { width: 320, height: 740 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    await page.goto("http://127.0.0.1:4318/debug");
    await page.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
    await chooseOption(page.getByLabel("플레이 인원"), "6");
    await page.getByRole("button", { name: "게임 시작", exact: true }).tap();
    await page
      .getByRole("button", { name: "주사위 굴리기", exact: true })
      .tap();
    await page.getByRole("button", { name: "점수 기록", exact: true }).tap();
    const book = page.getByRole("region", { name: "요트 다이스 점수판" });
    const body = book.locator(".sheetBody");
    const header = book.locator(".sheetHead");
    await expect(header).toBeFocused();
    await expect(book.getByRole("columnheader")).toHaveCount(7);
    const dims = await body.evaluate((n) => ({
      viewport: innerWidth,
      pageWidth: document.documentElement.scrollWidth,
      width: n.clientWidth,
      scroll: n.scrollWidth,
    }));
    expect(dims.pageWidth).toBeLessThanOrEqual(dims.viewport);
    expect(dims.scroll).toBeGreaterThan(dims.width);
    await expect(book.locator('td:not([data-you="true"]) button')).toHaveCount(
      0,
    );
    const category = book.locator("[data-score-row] th").first();
    const start = (await category.boundingBox())!.x;
    await body.evaluate((n) => {
      n.scrollLeft = n.scrollWidth;
    });
    await expect
      .poll(async () => Math.abs((await category.boundingBox())!.x - start))
      .toBeLessThanOrEqual(1);
    await body.evaluate((n) => {
      n.scrollLeft = 0;
    });
    await page.keyboard.press("Tab");
    await expect(body).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect
      .poll(() => body.evaluate((n) => n.scrollLeft))
      .toBeGreaterThan(0);
    await page.keyboard.press("Tab");
    const firstScore = book.locator("tbody button").first();
    await expect(firstScore).toBeFocused();
    expect(
      await firstScore.evaluate((n) =>
        parseFloat(getComputedStyle(n).outlineWidth),
      ),
    ).toBeGreaterThanOrEqual(2);
    await book.screenshot({
      path: info.outputPath("yacht-scorebook-six-320.png"),
    });
  } finally {
    await page.close();
  }
});
