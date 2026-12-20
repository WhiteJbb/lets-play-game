import { chooseOption } from "./table-select-driver.ts";
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { Id } from "../shared/games.ts";

const solo = "http://127.0.0.1:4318/debug";
const button = (p: Page, name: string | RegExp) =>
  p.getByRole("button", { name, exact: typeof name === "string" });
const games = {
  yacht: ".yachtStation",
  one: ".oneCircle",
  stud: ".studScene",
  blackjack: ".blackjackScene",
  liar: ".liarScene",
  gomoku: ".gomokuScene",
  hearts: ".heartScene",
  sevens: ".sevenScene",
  eights: ".switchEight",
  domino: ".dominoScene",
} as const;
type Original = keyof typeof games;
const start = async (p: Page, id: Id) => {
  await chooseOption(p.getByLabel("미리볼 게임"), id);
  await button(p, "게임 시작").click();
  await expect(p.locator(".play")).toHaveAttribute("data-game", id);
};
const switchSeat = async (p: Page) => {
  const actor = p
    .getByRole("group", { name: "조작할 좌석" })
    .getByRole("button", { name: /차례/ });
  await actor.click();
};

test("ten deliberately different scenes at desktop and portrait size, with real pieces mid-turn", async ({
  browser,
}, info) => {
  for (const width of [1280, 390]) {
    const page = await browser.newPage({
      viewport: { width, height: width === 390 ? 844 : 960 },
      isMobile: width === 390,
      hasTouch: width === 390,
    });
    await page.goto(solo);
    await page.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (const id of Object.keys(games) as Original[]) {
      await start(page, id);
      const scene = page.locator(games[id]);
      await expect(scene).toBeVisible();
      if (id === "yacht") {
        await button(page, "주사위 굴리기").click();
        await page.locator(".dice button").first().click();
        await expect(page.locator(".dice button").first()).toHaveAttribute(
          "aria-pressed",
          "true",
        );
      } else if (id === "liar") {
        await button(page, "선언").click();
        await expect(page.locator(".bidSlate")).toContainText("1이 1개 이상");
        await switchSeat(page);
        await button(page, "도전!").click();
        await expect(page.locator(".reveals")).toBeVisible();
        await expect(page.locator(".tableSeat .leatherCup")).toHaveCount(0);
        await expect(page.locator(".tableSeat .cupRevealed")).toHaveCount(1);
      } else if (id === "hearts") {
        for (let i = 0; i < 4; i++) {
          await switchSeat(page);
          await page.locator(".hand .paper:enabled").first().click();
        }
        await expect(page.locator(".trickWell .card")).toHaveCount(4);
        await expect(page.locator(".trickWell[data-gained=true]")).toHaveCount(
          1,
        );
      } else if (id === "sevens") {
        await switchSeat(page);
        await page.locator(".hand .paper:enabled").first().click();
        await expect(scene.locator('[data-anchor="true"].laid')).toHaveCount(1);
      } else if (id === "domino") {
        await page.locator(".bones button:enabled").first().click();
        await expect(scene.locator(".chain .bone")).toHaveCount(1);
      } else if (id === "gomoku") {
        await page
          .getByRole("button", { name: "8열 8행", exact: true })
          .click();
        await expect(scene.locator(".grid [data-hit=true] .dark")).toHaveCount(
          1,
        );
      } else if (id === "stud") {
        await expect(scene.locator("[aria-current=step]")).toBeVisible();
        await expect(
          page.locator(".tableSeats [aria-label='뒷면']"),
        ).toHaveCount(2);
      } else if (id === "blackjack") {
        if ((await page.locator(".winner").count()) === 0) {
          await expect(
            page.locator(".tableSeats [aria-label='뒷면']").first(),
          ).toBeVisible();
          await expect(scene.locator(".blackjackScore")).toContainText(
            "내 점수",
          );
        }
      } else {
        await expect(
          scene.locator(".stationsDiscard .card[data-rank]"),
        ).toHaveCount(1);
        await expect(scene.locator(".suitRouting [data-on=true]")).toHaveCount(
          1,
        );
        await expect(scene.locator(".suitRouting strong")).toContainText(
          "현재 무늬",
        );
        await expect(page.locator(".tableSeats [data-rank]")).toHaveCount(0);
      }
      const widths = await scene.evaluate((node) => ({
        visible: node.clientWidth,
        content: node.scrollWidth,
        page: document.documentElement.scrollWidth,
        viewport: window.innerWidth,
      }));
      expect(widths.content, id + " scene width").toBeLessThanOrEqual(
        widths.visible + 2,
      );
      expect(widths.page, id + " viewport width").toBeLessThanOrEqual(
        widths.viewport,
      );
      await page
        .locator(".play")
        .screenshot({ path: info.outputPath(id + "-" + width + ".png") });
    }
    expect(errors).toEqual([]);
    await page.close();
  }
});

test("result card uses the real viewer outcome; rematch and motion setting stay intact", async ({
  page,
}, info) => {
  await page.goto(solo);
  await start(page, "gomoku");
  await button(page, "결과까지 진행").click();
  const verdict = page.getByRole("region", { name: "게임 결과" });
  await expect(verdict).toHaveAttribute("data-outcome", /^(win|draw|loss)$/);
  const labels = { win: "승리", draw: "무승부", loss: "패배" } as const;
  const own = (await verdict.getAttribute(
    "data-outcome",
  )) as keyof typeof labels;
  await expect(
    verdict.getByRole("heading", { name: labels[own], exact: true }),
  ).toBeVisible();
  await expect(verdict.locator(".finishStatement")).toContainText(
    /승리|무승부/,
  );
  await expect(verdict).toHaveCSS("animation-name", "none");
  await page
    .locator(".play")
    .screenshot({ path: info.outputPath("result-gomoku.png") });
  await button(page, "다시 하기").click();
  await expect(verdict).toHaveCount(0);
  await expect(page.locator(".gomokuKey")).toContainText("첫 수");
});
