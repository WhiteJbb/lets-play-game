import { expect, test } from "@playwright/test";
import { chooseOption } from "./table-select-driver.ts";
import { prepareOldMaid } from "./old-maid-input.ts";
for (const [width, height, full] of [
  [1280, 720, false],
  [1744, 1350, true],
] as const) {
  test(`Old Maid long rack and after-draw pairing at ${width}`, async ({
    browser,
  }, info) => {
    const page = await browser.newPage({
      viewport: { width, height },
      screen: { width, height },
      reducedMotion: "reduce",
    });
    try {
      await page.goto("http://127.0.0.1:4318/debug");
      await page
        .getByRole("checkbox", { name: "다른 좌석 자동 진행" })
        .uncheck();
      await chooseOption(
        page.getByRole("combobox", { name: "미리볼 게임" }),
        "oldmaid",
      );
      await chooseOption(
        page.getByRole("combobox", { name: "플레이 인원" }),
        "3",
      );
      await page
        .getByRole("button", { name: "게임 시작", exact: true })
        .click();
      if (full)
        await page
          .getByRole("button", { name: "전체 화면", exact: true })
          .click();
      else await page.locator(".roomStage").evaluate((n) => n.scrollIntoView());
      await expect(page.locator(".maidOwnSlot")).toHaveCount(18);
      await expect(page.locator(".maidPairTray")).toBeInViewport({ ratio: 1 });
      const rack = page.locator(".maidOwnCards");
      await expect(rack).toBeInViewport({ ratio: 1 });
      if (!full)
        expect(await rack.evaluate((n) => n.scrollWidth > n.clientWidth)).toBe(
          true,
        );
      await page.screenshot({ path: info.outputPath("long-rack.png") });
      if (full)
        await page
          .getByRole("button", { name: "전체 화면 종료", exact: true })
          .click();
      await prepareOldMaid([page], true);
      await page
        .getByRole("group", { name: "조작할 좌석" })
        .getByRole("button", { name: /차례/ })
        .click();
      if (full)
        await page
          .getByRole("button", { name: "전체 화면", exact: true })
          .click();
      else await page.locator(".roomStage").evaluate((n) => n.scrollIntoView());
      await page
        .getByRole("group", { name: "뒷면 한 장 고르기" })
        .getByRole("button")
        .first()
        .click();
      await expect(page.locator(".privateReceipt")).toBeVisible();
      if (!full)
        await page.locator(".roomStage").evaluate((n) => n.scrollIntoView());
      await page.screenshot({ path: info.outputPath("after-draw.png") });
      await expect(page.locator(".maidOwnHand")).toBeInViewport({ ratio: 1 });
    } finally {
      await page.close();
    }
  });
}
