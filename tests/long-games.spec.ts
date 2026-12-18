import { chooseOption } from "./table-select-driver.ts";
import { expect, test } from "@playwright/test";
import { nightRules } from "../shared/night-market.ts";

for (const width of [1440, 320]) {
  test(`both campaign boards reach the same final-record UI at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: width === 320 ? 740 : 900 });
    await page.goto("http://127.0.0.1:4318/debug");
    for (const game of [
      {
        id: "world-trip",
        board: ".nightMarketTable",
        round: `${nightRules.setup.rounds[2]} / ${nightRules.setup.rounds[2]}`,
        finalLabel: "최종 정산",
        unit: /[\d,]+원/,
      },
      {
        id: "journey",
        board: ".journeyBoard",
        round: "10년차, 총 10년",
        finalLabel: "열 해의 최종 기록",
        unit: /\d+점/,
      },
    ]) {
      await chooseOption(page.getByLabel("미리볼 게임"), game.id);
      await chooseOption(page.getByLabel("플레이 인원"), "2");
      await page
        .getByRole("button", { name: "게임 시작", exact: true })
        .click();
      const board = page.locator(game.board);
      await expect(board).toBeVisible();
      await (
        game.id === "world-trip" ? board : page.locator(".play")
      ).screenshot({
        path: info.outputPath(`${game.id}-opening-${width}.png`),
      });
      await page.getByRole("button", { name: "결과까지 진행" }).click();
      const isNight = game.id === "world-trip";
      const result = page.getByRole("region", {
        name: isNight ? "최종 정산" : "게임 결과",
      });
      if (isNight)
        await expect(result.getByRole("heading")).toContainText(
          /승리|공동 1위/,
        );
      else
        await expect(
          result.getByRole("heading", { name: game.finalLabel }),
        ).toBeVisible();
      const seats = isNight
        ? result.getByRole("listitem")
        : result
            .getByRole("list", { name: "참가자 최종 기록" })
            .getByRole("listitem");
      await expect(seats).toHaveCount(2);
      const scores = (
        await seats
          .locator(isNight ? "strong" : ".finishScore")
          .allTextContents()
      ).sort();
      for (const score of scores) expect(score).toMatch(game.unit);
      if (isNight)
        await expect(seats.first()).toHaveAttribute("data-won", "true");
      else
        await expect(seats.first()).toHaveAttribute(
          "data-seat-outcome",
          /win|draw/,
        );
      await result.screenshot({
        path: info.outputPath(`${game.id}-result-${width}.png`),
      });
      await result
        .getByRole("button", { name: isNight ? "최종 지도" : "마지막 판 보기" })
        .click();
      await expect(board).toBeVisible();
      if (isNight) {
        await expect(board).toContainText(game.round);
        await expect(
          board
            .getByRole("complementary", { name: "참가자와 현금" })
            .locator(".nightSeatCash"),
        ).toHaveCount(2);
        await board.getByRole("button", { name: "정산 다시 보기" }).click();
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
