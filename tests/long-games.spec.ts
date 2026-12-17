import { expect, test } from "@playwright/test";
import { MARKET_ROUNDS } from "../shared/market.ts";

for (const width of [1440, 320]) {
  test(`both campaign boards reach the same final-record UI at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: width === 320 ? 740 : 900 });
    await page.goto("http://127.0.0.1:4318/debug");
    for (const game of [
      {
        id: "market",
        board: ".marketGame",
        round: `${MARKET_ROUNDS} / ${MARKET_ROUNDS}`,
        finalLabel: "최종 자산",
        unit: /\d+칩/,
      },
      {
        id: "journey",
        board: ".journeyBoard",
        round: "10년차, 총 10년",
        finalLabel: "열 해의 최종 기록",
        unit: /\d+점/,
      },
    ]) {
      await page.getByLabel("미리볼 게임").selectOption(game.id);
      await page.getByLabel("플레이 인원").selectOption("2");
      await page
        .getByRole("button", { name: "게임 시작", exact: true })
        .click();
      const board = page.locator(game.board);
      await expect(board).toBeVisible();
      await page.locator(".play").screenshot({
        path: info.outputPath(`${game.id}-opening-${width}.png`),
      });
      await page.getByRole("button", { name: "결과까지 진행" }).click();
      const result = page.getByRole("region", { name: "게임 결과" });
      await expect(
        result.getByRole("heading", { name: game.finalLabel }),
      ).toBeVisible();
      const seats = result
        .getByRole("list", { name: "참가자 최종 기록" })
        .getByRole("listitem");
      await expect(seats).toHaveCount(2);
      const scores = (
        await seats.locator(".finishScore").allTextContents()
      ).sort();
      for (const score of scores) expect(score).toMatch(game.unit);
      await expect(seats.first()).toHaveAttribute(
        "data-seat-outcome",
        /win|draw/,
      );
      await result.screenshot({
        path: info.outputPath(`${game.id}-result-${width}.png`),
      });
      await result.getByRole("button", { name: "마지막 판 보기" }).click();
      await expect(board).toBeVisible();
      if (game.id === "market") {
        await expect(board).toContainText(game.round);
        expect(
          (
            await board
              .getByRole("list", { name: "플레이어 골목 자산" })
              .locator("b")
              .allTextContents()
          ).sort(),
        ).toEqual(scores);
      } else {
        await expect(board.locator(".mileYear")).toHaveAttribute(
          "aria-label",
          game.round,
        );
        expect(scores).toContain(
          await board.locator(".milePassport summary strong").innerText(),
        );
      }
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
      await result.getByRole("button", { name: "다시 하기" }).click();
      await expect(result).toHaveCount(0);
    }
  });
}
