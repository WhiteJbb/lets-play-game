import { chooseOption } from "./table-select-driver.ts";
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
const solo = "http://127.0.0.1:4318/debug";
async function open(page: Page, game: string, count?: number) {
  if (page.url() !== solo) await page.goto(solo);
  await expect(
    page.getByRole("heading", { name: "혼자 플레이 미리보기" }),
  ).toBeVisible({ timeout: 45000 });
  await page.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
  await chooseOption(page.getByLabel("미리볼 게임"), game);
  if (count) await chooseOption(page.getByLabel("플레이 인원"), String(count));
  await page.getByRole("button", { name: "게임 시작", exact: true }).click();
  await expect(page.locator(".fieldTop")).toBeVisible();
}
test.use({
  actionTimeout: 15000,
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  },
});
const games = [
  "chess",
  "janggi",
  "gomoku",
  "yut",
  "blackjack",
  "stud",
  "hearts",
  "sevens",
  "eights",
  "oldmaid",
  "liar",
  "domino",
];
test("all redesigned games retain identities, real turns and one current-turn announcement", async ({
  page,
}, info) => {
  test.setTimeout(300000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const game of games) {
    await open(page, game);
    const count = Number(await page.getByLabel("플레이 인원").inputValue());
    await expect(page.locator(".playerSignature")).toHaveCount(count);
    await expect(page.locator(".playerSignature > strong")).not.toHaveText([]);
    await expect(page.locator(".playSeatTurn")).toHaveCount(0);
    expect(
      await page
        .locator(".roomStage")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      game,
    ).toBe(true);
    await page
      .getByRole("button", { name: "한 수 자동 진행", exact: true })
      .click();
    await expect(page.locator(".playerSignature")).toHaveCount(count);
    await page
      .locator(".roomStage")
      .screenshot({ path: info.outputPath(`${game}-1440.png`) });
  }
  expect(errors).toEqual([]);
});
for (const [width, height] of [
  [1280, 720],
  [1440, 900],
  [1920, 1080],
  [390, 844],
  [320, 720],
]) {
  test(`player edition fits ${width} normal and fullscreen`, async ({
    page,
  }, info) => {
    test.setTimeout(300000);
    await page.setViewportSize({ width, height });
    for (const game of ["stud", "liar", "chess", "domino"]) {
      await open(page, game, ["stud", "liar"].includes(game) ? 6 : 2);
      const fit = async () => {
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1,
          ),
          game,
        ).toBe(true);
        expect(
          await page
            .locator(".roomStage")
            .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
          game,
        ).toBe(true);
        const names = await page
          .locator(".playerSignature > strong")
          .evaluateAll((nodes) =>
            nodes.map((n) => ({
              width: n.getBoundingClientRect().width,
              size: parseFloat(getComputedStyle(n).fontSize),
            })),
          );
        expect(
          names.every(
            (n) => n.width >= 20 && n.size >= (width < 700 ? 12 : 16),
          ),
          `${game} name fit ${JSON.stringify(names)}`,
        ).toBe(true);
      };
      await fit();
      if (game === "chess" && width >= 1100) {
        const contained = await page.locator(".woodRim").evaluate((el) => {
          const board = el.getBoundingClientRect();
          const stage = el.closest(".roomStage")!.getBoundingClientRect();
          return board.bottom <= stage.bottom + 1;
        });
        expect(contained, "normal board fits its table").toBe(true);
      }
      await page
        .locator(".roomStage")
        .screenshot({ path: info.outputPath(`${game}-${width}-normal.png`) });
      await page
        .getByRole("button", { name: "전체 화면", exact: true })
        .click();
      await expect(page.locator(".roomStage")).toHaveClass(/immersive/);
      await fit();
      if (width >= 1280) {
        const outside = await page
          .locator(".playerSignature")
          .evaluateAll(
            (nodes) =>
              nodes
                .map((n) => n.getBoundingClientRect())
                .filter(
                  (r) =>
                    r.y < 0 ||
                    r.bottom > innerHeight + 1 ||
                    r.right > innerWidth + 1,
                ).length,
          );
        expect(outside, `${game} fullscreen identity in viewport`).toBe(0);
      }
      await page.screenshot({
        path: info.outputPath(`${game}-${width}-fullscreen.png`),
      });
      if (await page.evaluate(() => !!document.fullscreenElement))
        await page.evaluate(() => document.exitFullscreen());
      else
        await page
          .getByRole("button", { name: "집중 모드 종료", exact: true })
          .click();
      await expect(page.locator(".roomStage")).toHaveAttribute(
        "data-fullscreen",
        "normal",
      );
    }
  });
}
test("One Card and Yacht retain their established player surfaces", async ({
  page,
}) => {
  for (const game of ["one", "yacht"]) {
    await open(page, game);
    await expect(page.locator(".playerSignature")).toHaveCount(0);
    await expect(page.locator(".selfTag > strong")).toContainText("민트");
  }
});

test("normal chess and janggi boards contain their pieces at short PC sizes", async ({
  page,
}, info) => {
  test.setTimeout(120000);
  for (const game of ["chess", "janggi"]) {
    await page.setViewportSize({ width: 1280, height: 720 });
    await open(page, game, 2);
    const geometry = await page.locator(".woodRim").evaluate((el) => {
      const board = el.getBoundingClientRect();
      const stage = el.closest(".roomStage")!.getBoundingClientRect();
      const letter = el.querySelector(".duelCell .man b");
      const cell = el.querySelector(".duelCell")!.getBoundingClientRect();
      return {
        contained: board.bottom <= stage.bottom + 1,
        width: board.width,
        letteringFits:
          !letter || parseFloat(getComputedStyle(letter).fontSize) < cell.width,
      };
    });
    expect(geometry.contained).toBe(true);
    expect(geometry.width).toBeGreaterThan(450);
    expect(geometry.letteringFits).toBe(true);
    await page
      .locator(".roomStage")
      .screenshot({ path: info.outputPath(`${game}-short-pc-final.png`) });
  }
});

test("Liar cup count keeps its accessible label without a repeated visible badge", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "liar", 6);
  await expect(page.locator(".playerResource")).toHaveCount(6);
  await expect(page.locator(".leatherMini").first()).toHaveAttribute(
    "aria-label",
    "5개 비공개 주사위",
  );
  await expect(page.locator(".leatherCup > b").first()).toBeHidden();
  await page
    .locator(".roomStage")
    .screenshot({ path: info.outputPath("liar-final.png") });
});
