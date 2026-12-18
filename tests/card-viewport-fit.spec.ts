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
const sizes = [
  [1152, 768, false],
  [1280, 720, false],
  [1440, 900, false],
  [1744, 1350, true],
  [1920, 1080, true],
  [2560, 1080, true],
] as const;
for (const [width, height, full] of sizes) {
  test(`card tables fit ${width}×${height} ${full ? "native fullscreen" : "normal window"}`, async ({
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
        await expect(page.locator(".play")).toHaveAttribute("data-game", game);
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
        } else {
          // Debug-only controls live above the room, unlike the multiplayer entry.
          await page
            .locator(".roomStage")
            .evaluate((n) => n.scrollIntoView({ block: "start" }));
        }
        const active = page.locator(
          ".dock button:enabled,.cardStockAction:enabled,.maidOwnSlot:enabled",
        );
        for (const button of await active.all())
          await expect(button, game).toBeInViewport({ ratio: 0.99 });
        const sizes = await page.locator(".roomStage").evaluate((node) => ({
          overflow: node.scrollWidth - node.clientWidth,
          bottom: node.querySelector(".cardCourt")!.getBoundingClientRect()
            .bottom,
          fonts: [
            ...node.querySelectorAll(
              ".dock button,.tableBrief,.turn,.playSeatIdentity > strong",
            ),
          ].map((n) => parseFloat(getComputedStyle(n).fontSize)),
        }));
        expect(sizes.overflow, game).toBeLessThanOrEqual(1);
        expect(sizes.bottom, game).toBeLessThanOrEqual(height + 1);
        expect(Math.max(...sizes.fonts), game).toBeLessThanOrEqual(24);
        if (game === "sevens") {
          const clearance = await page.locator(".cardCourt").evaluate((n) => {
            const board = n
              .querySelector(".sevenScene")!
              .getBoundingClientRect();
            const left = n
              .querySelector('[data-court-slot="left"]')!
              .getBoundingClientRect();
            const right = n
              .querySelector('[data-court-slot="right"]')!
              .getBoundingClientRect();
            return [board.left - left.right, right.left - board.right];
          });
          expect(
            Math.min(...clearance),
            "Sevens side seats clear board",
          ).toBeGreaterThanOrEqual(0);
        }
        await page.screenshot({
          path: info.outputPath(`${game}-${width}.png`),
        });
      }
    } finally {
      await page.close();
    }
  });
}
