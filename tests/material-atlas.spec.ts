import { chooseOption } from "./table-select-driver.ts";
import { expect, test } from "@playwright/test";
import { ids } from "../shared/games.ts";

test("materials are route-scoped and every hidden card uses one anonymous print", async ({
  page,
}) => {
  const paths: string[] = [];
  page.on("request", (request) => paths.push(new URL(request.url()).pathname));
  await page.goto("/");
  const lobby = page.locator(".titleFrame");
  await expect(lobby).toHaveCSS("background-image", /felt-green/);
  await expect(lobby).toHaveCSS("border-image-source", /walnut/);
  await expect
    .poll(() => paths.some((path) => /felt-green.*\.webp$/.test(path)))
    .toBeTruthy();
  expect(
    paths.some((path) =>
      /board-maple|card-back|book-cloth|stage-pearwood/.test(path),
    ),
  ).toBeFalsy();
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCSS(
    "background-image",
    /book-cloth/,
  );
  await expect
    .poll(() => paths.some((path) => /book-cloth.*\.webp$/.test(path)))
    .toBeTruthy();
  expect(
    paths.some((path) => /board-maple|card-back|stage-pearwood/.test(path)),
  ).toBeFalsy();

  await page.goto("http://127.0.0.1:4318/debug");
  const begin = async (game: string) => {
    await chooseOption(page.getByLabel("미리볼 게임"), game);
    await page.getByRole("button", { name: "게임 시작", exact: true }).click();
    await expect(page.locator(`.play[data-game="${game}"]`)).toBeVisible();
  };
  await begin("one");
  const backs = page.locator(".tableSeats .card.back");
  await expect(backs.first()).toHaveCSS("background-image", /card-back/);
  const marks = await backs.evaluateAll((nodes) =>
    nodes.map((node) => ({
      image: getComputedStyle(node).backgroundImage,
      name: node.getAttribute("aria-label"),
      rank: node.getAttribute("data-rank"),
      suit: node.getAttribute("data-suit"),
    })),
  );
  expect(marks.length).toBeGreaterThan(1);
  expect(
    marks.every(
      (mark) =>
        mark.image === marks[0].image &&
        mark.name === "뒷면" &&
        !mark.rank &&
        !mark.suit,
    ),
  ).toBe(true);
  expect(paths.filter((path) => /card-back.*\.webp$/.test(path))).toHaveLength(
    1,
  );
  expect(
    paths.some((path) => /board-maple|stage-pearwood/.test(path)),
  ).toBeFalsy();
  await begin("gomoku");
  await expect(page.locator(".woodGrid")).toHaveCSS(
    "background-image",
    /stage-pearwood/,
  );
  await expect
    .poll(
      () => paths.filter((path) => /stage-pearwood.*\.webp$/.test(path)).length,
    )
    .toBe(1);
});

test("every game uses the generated table finish at 390px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:4318/debug");
  const chooser = page.getByLabel("미리볼 게임");
  await expect(chooser).toBeVisible();
  await chooser.click();
  const games = await page
    .getByRole("option")
    .evaluateAll((opts) => opts.map((opt) => opt.getAttribute("data-value")));
  await page.keyboard.press("Escape");
  expect(games).toEqual(ids);
  for (const game of ids) {
    await chooseOption(chooser, game);
    await page.getByRole("button", { name: "게임 시작", exact: true }).click();
    const felt = page.locator(`.play[data-game="${game}"] .felt`);
    await expect(felt).toHaveCSS(
      "background-image",
      /(?:felt-green|book-cloth).*walnut/,
    );
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(390);
  }
});
