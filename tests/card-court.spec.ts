import { chooseOption } from "./table-select-driver.ts";
import { expect, test } from "@playwright/test";

test("a four-seat card table reads around the piles; draw works on the deck with both keyboard and touch", async ({
  browser,
}, info) => {
  for (const width of [1440, 390, 320]) {
    const page = await browser.newPage({
      viewport: { width, height: width === 1440 ? 900 : 844 },
      isMobile: width < 500,
      hasTouch: width < 500,
      reducedMotion: "reduce",
    });
    try {
      await page.goto("http://127.0.0.1:4318/debug");
      await page
        .getByRole("checkbox", { name: "다른 좌석 자동 진행" })
        .uncheck();
      await chooseOption(page.getByLabel("미리볼 게임"), "one");
      await chooseOption(page.getByLabel("플레이 인원"), "4");
      await page
        .getByRole("button", { name: "게임 시작", exact: true })
        .click();
      const table = page.locator('.play[data-game="one"]');
      const court = table.locator(".cardCourt");
      const names = court.getByRole("group", { name: "상대 자리" });
      const stock = court.getByRole("button", {
        name: "한 장 뽑기",
        exact: true,
      });
      await expect(names.locator(".tableSeat")).toHaveCount(3);
      await expect(stock).toBeEnabled();
      await expect(
        table.locator(".dock").getByRole("button", { name: "한 장 뽑기" }),
      ).toHaveCount(0);
      const bounds = await court.evaluate((node) => {
        const rect = (name: string) =>
          node.querySelector(name)!.getBoundingClientRect();
        const left = rect('[data-court-slot="left"]');
        const far = rect('[data-court-slot="far"]');
        const right = rect('[data-court-slot="right"]');
        const play = rect(".shedStations");
        const hand = rect(".hand .paper");
        return {
          left: left.right,
          right: right.left,
          far: far.bottom,
          playLeft: play.left,
          playRight: play.right,
          playTop: play.top,
          handWidth: hand.width,
          overflow: document.documentElement.scrollWidth,
        };
      });
      expect(bounds.overflow).toBeLessThanOrEqual(width);
      expect(bounds.handWidth).toBeGreaterThanOrEqual(
        width === 1440 ? 100 : 44,
      );
      expect(bounds.far).toBeLessThanOrEqual(bounds.playTop);
      const deck = await stock.boundingBox();
      expect(deck?.width).toBeGreaterThanOrEqual(44);
      expect(deck?.height).toBeGreaterThanOrEqual(44);
      await expect(court.locator(".tableSeats [data-rank]")).toHaveCount(0);
      await court.screenshot({
        path: info.outputPath("card-court-" + width + ".png"),
      });
      if (width === 1440) {
        expect(bounds.left).toBeLessThanOrEqual(bounds.playLeft + 10);
        expect(bounds.right).toBeGreaterThanOrEqual(bounds.playRight - 10);
        await stock.focus();
        await expect(stock).toBeFocused();
        await expect(stock).toHaveCSS("outline-width", "3px");
        await page.keyboard.press("Enter");
      } else await stock.tap();
      await expect(court.locator(".hand .paper")).toHaveCount(8);
      await expect(
        court.getByRole("button", { name: "한 장 뽑기", exact: true }),
      ).toHaveCount(0);
      await expect(court.locator(".tableSeats .seatTurn")).toHaveCount(1);
      await expect(court.locator(".tableSeats [data-rank]")).toHaveCount(0);
    } finally {
      await page.close();
    }
  }
});
