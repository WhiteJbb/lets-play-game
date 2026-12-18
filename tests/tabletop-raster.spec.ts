import { chooseOption } from "./table-select-driver.ts";
import { swipeYut } from "./yut-input.ts";
import { expect, test, type Locator, type Page } from "@playwright/test";

const solo = "http://127.0.0.1:4318/debug";
const buttons = (p: Page, name: string | RegExp) =>
  p.getByRole("button", { name, exact: typeof name === "string" });

async function texture(node: Locator, name: string) {
  await expect(node).toBeVisible();
  const image = await node.evaluate(async (el) => {
    const urls =
      getComputedStyle(el).backgroundImage.matchAll(/url\("([^"]+)"\)/g);
    return Promise.all(
      Array.from(urls, async (match) => {
        const img = new Image();
        img.src = match[1];
        await img.decode();
        return [match[1], img.naturalWidth, img.naturalHeight] as const;
      }),
    );
  });
  const found = image.find(([url]) => url.includes(name));
  expect(
    found,
    name + " asset in " + image.map(([url]) => url).join(", "),
  ).toBeDefined();
  expect(found?.[1], name + " loads").toBeGreaterThan(70);
  expect(found?.[2], name + " loads").toBeGreaterThan(70);
}
async function actor(page: Page) {
  await page
    .getByRole("group", { name: "조작할 좌석" })
    .getByRole("button", { name: /차례$/ })
    .click();
}
async function movement(page: Page, a: string, b: string) {
  await page.locator('[data-square="' + a + '"]').click();
  const dest = page.locator('[data-square="' + b + '"]');
  await expect(dest).toHaveClass(/target/);
  await dest.click();
  return dest.locator(".man");
}

for (const [width, height] of [
  [1440, 920],
  [320, 750],
]) {
  test(`photographed surfaces and props follow real actions in seven tables at ${width}px`, async ({
    browser,
  }, info) => {
    const page = await browser.newPage({
      viewport: { width, height },
      isMobile: width === 320,
      hasTouch: width === 320,
      reducedMotion: "reduce",
    });
    try {
      await page.goto(solo);
      await page
        .getByRole("checkbox", { name: "다른 좌석 자동 진행" })
        .uncheck();
      const select = page.getByLabel("미리볼 게임");
      for (const game of [
        "yacht",
        "liar",
        "gomoku",
        "chess",
        "janggi",
        "yut",
        "domino",
      ] as const) {
        await chooseOption(select, game);
        await buttons(page, "게임 시작").click();
        const stage = page.locator('.play[data-game="' + game + '"]');
        await expect(stage).toBeVisible();
        expect(
          await stage.evaluate((n) =>
            getComputedStyle(n).getPropertyValue("--stage-photo"),
          ),
        ).toMatch(/stage-.*\.webp/);
        if (game === "yacht") {
          const tray = stage.locator(".yachtPlayTray");
          await texture(tray.locator(".yachtRollWell"), "stage-spruce-felt");
          await texture(tray, "stage-smoked-oak");
          await buttons(page, "주사위 굴리기").click();
          await expect(tray).toHaveAttribute("data-dice-renderer", "flat");
          const die = tray.locator(".yachtDieControl").first();
          await die.click();
          await expect(die).toHaveAttribute("aria-pressed", "true");
          await texture(die.locator(".diceToken"), "prop-dice-ivory");
        } else if (game === "liar") {
          await texture(
            stage.locator(".liarMyCup .cupPhoto"),
            "prop-saddle-cup",
          );
          await expect(stage.locator(".liarDice .diceToken")).toHaveCount(5);
          await expect(stage.locator(".tableSeats .diceToken")).toHaveCount(0);
          await buttons(page, "선언").click();
          await expect(stage.locator(".bidSlate")).toContainText("이상");
        } else if (game === "gomoku") {
          await texture(stage.locator(".woodGrid"), "stage-pearwood");
          const point = buttons(page, "8열 8행");
          await point.focus();
          await point.press("Enter");
          await texture(
            stage.locator(".woodGrid .recent.dark"),
            "prop-slate-stone",
          );
          await actor(page);
          await buttons(page, "8열 9행").click();
          await texture(
            stage.locator(".woodGrid .recent.white"),
            "prop-shell-stone",
          );
          await expect(
            stage.locator(
              '.motionPiece[data-motion-material="stone"][data-motion-active]',
            ),
          ).toHaveCount(0);
        } else if (game === "chess") {
          await expect
            .poll(() => stage.locator(".duelCell .chessPhoto").count())
            .toBe(32);
          const figures = await stage
            .locator(".duelCell .chessPhoto")
            .evaluateAll((els) =>
              [
                ...new Set(els.map((n) => n.getAttribute("data-figure"))),
              ].sort(),
            );
          expect(figures).toEqual(["b", "k", "n", "p", "q", "r"]);
          const moved = await movement(page, "e2", "e4");
          await texture(moved.locator(".chessPhoto"), "prop-chess-atlas");
        } else if (game === "janggi") {
          await expect(stage.locator(".duelCell .man b").first()).toBeVisible();
          await texture(stage.locator(".janggiLines"), "stage-pearwood");
          await texture(await movement(page, "a4", "a5"), "prop-janggi-wood");
        } else if (game === "yut") {
          await texture(stage.locator(".yutBoard"), "stage-pearwood");
          await expect(stage.locator(".yutThrow")).toHaveAttribute(
            "data-yut-renderer",
            "flat",
          );
          const newPawn = buttons(page, /^새 말 꺼내기/);
          for (let roll = 0; roll < 12 && !(await newPawn.count()); roll++)
            await swipeYut(page);
          await newPawn.click();
          await stage.locator(".yutChoices button").first().click();
          await expect(stage.locator(".yutBoard .bluePawn")).toHaveCount(1);
        } else {
          await texture(stage.locator(".dominoTrack"), "stage-oxblood-cloth");
          await stage.locator(".bones button:enabled").first().click();
          const played = stage.locator(".chain .materialBone");
          await texture(stage.locator(".boneRail"), "stage-smoked-oak");
          await expect(played.locator("svg.boneSurface")).toHaveCount(1);
          const pips = await played
            .locator(".boneHalf")
            .evaluateAll((halves) =>
              halves.map((half) => [
                Number(half.getAttribute("data-face")),
                half.querySelectorAll("[data-pip]").length,
              ]),
            );
          expect(pips.every(([face, dots]) => face === dots)).toBe(true);
        }
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
        await stage.screenshot({
          path: info.outputPath(`${game}-${width}.png`),
          animations: "disabled",
        });
      }
    } finally {
      await page.close();
    }
  });
}

test("production lobby does not fetch tabletop props or Three.js", async ({
  page,
}) => {
  const unexpected: string[] = [];
  page.on("request", (r) => {
    if (
      /(stage-(spruce|ink|oxblood|pearwood|smoked)|prop-(chess|saddle|janggi|slate|shell|yut|domino|dice)|three\.module)/.test(
        r.url(),
      )
    )
      unexpected.push(r.url());
  });
  await page.goto("/");
  await expect(buttons(page, "요트 다이스 2–6인")).toBeVisible();
  await page.waitForLoadState("networkidle");
  expect(unexpected).toEqual([]);
});
