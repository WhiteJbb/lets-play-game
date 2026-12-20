import { chooseOption } from "./table-select-driver.ts";
import { prepareOldMaid } from "./old-maid-input.ts";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Id } from "../shared/games.ts";

const panes = [
  ["one", ".oneCircle"],
  ["eights", ".switchEight"],
  ["sevens", ".sevenScene"],
  ["hearts", ".heartScene"],
  ["blackjack", ".blackjackScene"],
  ["stud", ".studScene"],
  ["oldmaid", ".maidStage"],
] as const satisfies [Id, string][];

const actor = (p: Page) =>
  p
    .getByRole("group", { name: "조작할 좌석" })
    .getByRole("button", { name: /차례/ });
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });

test("seven card games show real playable cards without covering the hand at 1440, 390 and 320", async ({
  browser,
}, info) => {
  for (const width of [1440, 390, 320]) {
    const p = await browser.newPage({
      viewport: { width, height: width === 1440 ? 900 : 844 },
      isMobile: width < 500,
      hasTouch: width < 500,
    });
    const errors: string[] = [];
    p.on("pageerror", (error) => errors.push(error.message));
    try {
      await p.goto("http://127.0.0.1:4318/debug");
      await p.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
      for (const [id, selector] of panes) {
        await chooseOption(
          p.getByRole("combobox", { name: "미리볼 게임" }),
          id,
        );
        await button(p, "게임 시작").click();
        const table = p.locator(".play[data-card-table]");
        await expect(table).toHaveAttribute("data-game", id);
        const scene = table.locator(selector);
        await expect(scene).toBeVisible();
        if (await actor(p).count()) await actor(p).click();

        if (id === "one" || id === "eights") {
          await expect(scene.locator(".deck small").first()).toHaveCSS(
            "position",
            "static",
          );
          await expect(
            scene.locator(".stationsDiscard .card[data-rank]"),
          ).toHaveCount(1);
          await expect(table.locator(".tableSeats [data-rank]")).toHaveCount(0);
        } else if (id === "sevens") {
          await table.locator(".paper:enabled").first().click();
          const index = scene.locator(".laid .laneIndex").first();
          if (width < 500) {
            await expect(index).toBeVisible();
            await expect(index).toHaveCSS(
              "background-color",
              "rgb(248, 238, 216)",
            );
            const inset = await index.evaluate(
              (tile) =>
                tile.getBoundingClientRect().top -
                tile.parentElement!.getBoundingClientRect().top,
            );
            expect(Math.abs(inset)).toBeLessThan(2);
          } else {
            await expect(index).toBeHidden();
            const face = scene.locator(".laid .card").first();
            await expect(face).toBeVisible();
            await expect(face).toHaveCSS(
              "background-color",
              "rgb(255, 250, 240)",
            );
          }
          await expect(scene.locator(".laid").first()).toHaveAccessibleName(
            /놓임/,
          );
        } else if (id === "hearts") {
          for (let i = 0; i < 4; i++) {
            await actor(p).click();
            await table.locator(".paper:enabled").first().click();
          }
          await expect(scene.locator(".trickTitle")).toContainText("4/4장");
          await expect(
            scene.locator(".trickWell[data-gained=true]"),
          ).toHaveCount(1);
        } else if (id === "blackjack") {
          if (!(await table.locator(".winner").count()))
            await expect(
              table.locator(".tableSeats .card.back"),
            ).not.toHaveCount(0);
        } else if (id === "stud") {
          await expect(scene.locator(".studKey")).toContainText("비공개");
          await expect(
            table.locator(".tableSeats [aria-label='뒷면']").first(),
          ).toBeVisible();
          await expect(
            table.locator(".hand [data-visibility=private]"),
          ).toHaveCount(2);
        } else {
          await prepareOldMaid([p], true);
          await actor(p).click();
          const fan = scene.getByRole("group", { name: "뒷면 한 장 고르기" });
          await expect(fan.getByRole("button").first()).toBeEnabled();
          await expect(fan.locator("[data-rank]")).toHaveCount(0);
          await fan.getByRole("button").first().click();
          await expect(table.locator(".privateReceipt")).toBeVisible();
        }
        const dock = table.locator(".dock");
        if (await dock.count()) {
          await expect(dock).toHaveCSS("position", "static");
          for (const c of await dock.locator(".buttons > button").all()) {
            const box = await c.boundingBox();
            expect(box?.height, id).toBeGreaterThanOrEqual(44);
          }
        }
        const fit = await table.evaluate((node) => {
          const rack = node.querySelector(".hand .cards");
          const dock = node.querySelector(".dock");
          const rackBox = rack?.getBoundingClientRect();
          const dockBox = dock?.getBoundingClientRect();
          return {
            width: document.documentElement.scrollWidth,
            gap: rackBox && dockBox ? dockBox.top - rackBox.bottom : 0,
          };
        });
        expect(fit.width, id).toBeLessThanOrEqual(width);
        expect(
          fit.gap,
          id + " action bar clears the hand",
        ).toBeGreaterThanOrEqual(-1);
        if (width > 320)
          await table.screenshot({
            path: info.outputPath(id + "-" + width + ".png"),
          });
      }
      expect(errors).toEqual([]);
    } finally {
      await p.close();
    }
  }
});
