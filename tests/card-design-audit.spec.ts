import { expect, test } from "@playwright/test";
import { chooseOption } from "./table-select-driver.ts";
const games = [
  "one",
  "stud",
  "blackjack",
  "hearts",
  "sevens",
  "eights",
  "oldmaid",
] as const;
for (const [width, height] of [
  [1280, 720],
  [1920, 1080],
] as const) {
  for (const full of [false, true]) {
    test(`card design ${width}x${height} ${full ? "fullscreen" : "window"}`, async ({
      browser,
    }, info) => {
      const page = await browser.newPage({
        viewport: { width, height },
        screen: { width, height },
        reducedMotion: "reduce",
      });
      try {
        for (const game of games) {
          await page.goto("http://127.0.0.1:4318/debug");
          await page
            .getByRole("checkbox", { name: "다른 좌석 자동 진행" })
            .uncheck();
          await chooseOption(
            page.getByRole("combobox", { name: "미리볼 게임" }),
            game,
          );
          await chooseOption(
            page.getByRole("combobox", { name: "플레이 인원" }),
            game === "hearts" ? "4" : "6",
          );
          await page
            .getByRole("button", { name: "게임 시작", exact: true })
            .click();
          await expect(page.locator(".play")).toHaveAttribute(
            "data-game",
            game,
          );
          const actor = page
            .getByRole("group", { name: "조작할 좌석" })
            .getByRole("button", { name: /차례/ });
          if (await actor.count()) await actor.click();
          if (full) {
            await page
              .getByRole("button", { name: "전체 화면", exact: true })
              .click();
            await expect(page.locator(".roomStage")).toHaveAttribute(
              "data-fullscreen",
              "native",
            );
          } else
            await page
              .locator(".roomStage")
              .evaluate((n) => n.scrollIntoView({ block: "start" }));
          await page.evaluate(() => document.fonts.ready);
          await expect(page.locator(".cardCourt")).toBeVisible();
          if (game === "oldmaid") {
            await expect(page.locator(".maidOwnCards")).toBeVisible();
            await expect(page.locator(".maidStage")).toBeVisible();
            if (!full)
              await page
                .locator(".roomStage")
                .evaluate((n) => n.scrollIntoView({ block: "start" }));
          }
          await page.screenshot({ path: info.outputPath(`${game}.png`) });
          const hidden = page.locator(".cardCourt .hiddenHand .card").first();
          if (await hidden.count()) {
            expect(
              (await hidden.boundingBox())!.width,
              `${game} physical card backs`,
            ).toBeGreaterThanOrEqual(full ? 28 : 26);
            await expect(
              page.locator(".cardCourt .hiddenHand > small").first(),
            ).not.toBeVisible();
          }
          if (game === "sevens") {
            await page.locator(".hand .paper:enabled").first().click();
            await expect(page.locator(".sevenScene .laid")).toHaveCount(1);
            await expect(page.locator(".sevenScene .laid .card")).toBeVisible();
            const clearance = await page
              .locator(".sevenScene")
              .evaluate((n) => {
                const cell = n.querySelector(".laid")!.getBoundingClientRect();
                const card = n
                  .querySelector(".laid .card")!
                  .getBoundingClientRect();
                return {
                  top: card.top - cell.top,
                  bottom: cell.bottom - card.bottom,
                };
              });
            expect(clearance.top).toBeGreaterThanOrEqual(-1);
            expect(clearance.bottom).toBeGreaterThanOrEqual(-1);
            for (const card of await page.locator(".hand .paper").all())
              await expect(card).toBeInViewport({ ratio: 0.98 });
            await page.screenshot({
              path: info.outputPath("sevens-first-card.png"),
            });
          }
          if (game === "oldmaid") {
            expect(
              (await page.locator(".maidPairTray").boundingBox())!.width,
            ).toBeLessThanOrEqual(650);
          }
          const data = await page.locator(".cardCourt").evaluate((n) => ({
            width: n.scrollWidth - n.clientWidth,
            bottom: n.getBoundingClientRect().bottom,
            players: [...n.querySelectorAll(".tableSeat")].map((el) => ({
              name: el.textContent,
              box: el.getBoundingClientRect().toJSON(),
            })),
            actions: [
              ...document.querySelectorAll(
                ".dock button:enabled,.cardStockAction:enabled",
              ),
            ].map((el) => ({
              name: el.textContent,
              box: el.getBoundingClientRect().toJSON(),
            })),
          }));
          await info.attach(`${game}-layout`, {
            body: JSON.stringify(data, null, 2),
            contentType: "application/json",
          });
          expect(data.width, game).toBeLessThanOrEqual(1);
          for (const action of data.actions) {
            expect
              .soft(action.box.bottom, `${game} ${action.name}`)
              .toBeLessThanOrEqual(height + 1);
            expect(action.box.left).toBeGreaterThanOrEqual(0);
            expect(action.box.right).toBeLessThanOrEqual(width);
          }
          if (full) await page.evaluate(() => document.exitFullscreen());
        }
      } finally {
        await page.close();
      }
    });
  }
}
