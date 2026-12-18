import { chooseOption } from "./table-select-driver.ts";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

const solo = "http://127.0.0.1:4318/debug";
const editions = [
  ["one", "stage-one-baize"],
  ["blackjack", "stage-blackjack-baize"],
  ["stud", "stage-stud-evening"],
  ["hearts", "stage-hearts-bottle-green"],
  ["sevens", "stage-sevens-nap"],
  ["eights", "stage-eights-petroleum"],
  ["oldmaid", "stage-oldmaid-linen"],
] as const;

async function begin(p: Page, game: string) {
  await p.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
  await chooseOption(p.getByLabel("미리볼 게임"), game);
  await chooseOption(
    p.getByLabel("플레이 인원"),
    game === "hearts" ? "4" : game === "oldmaid" ? "3" : "2",
  );
  await p.getByRole("button", { name: "게임 시작", exact: true }).click();
  return p.locator('.play[data-game="' + game + '"]');
}
function watch(p: Page) {
  const stage: string[] = [];
  p.on("request", (r) => {
    if (/stage-[0-9_a-z-]+\.webp/i.test(r.url())) stage.push(r.url());
  });
  return stage;
}

test("only the visited card stage raster is fetched and its playable hands remain private at 1440 and 390", async ({
  browser,
}, info) => {
  for (const width of [1440, 390]) {
    const p = await browser.newPage({
      viewport: { width, height: width === 1440 ? 950 : 844 },
      isMobile: width < 500,
      hasTouch: width < 500,
      reducedMotion: "reduce",
    });
    const calls = watch(p);
    try {
      await p.goto(solo);
      await expect(p.getByLabel("미리볼 게임")).toBeVisible();
      expect(calls).toHaveLength(0);
      for (const [idx, [game, asset]] of editions.entries()) {
        const table = await begin(p, game);
        const court = table.locator(".cardCourt");
        await expect(court).toBeVisible();
        await expect
          .poll(() =>
            court.evaluate(
              (el) => getComputedStyle(el, "::before").backgroundImage,
            ),
          )
          .toContain(asset);
        await expect
          .poll(() => calls.filter((u) => u.includes(asset)).length)
          .toBe(1);
        expect(new Set(calls).size).toBe(idx + 1);
        const firstCard = table.locator(".hand .cardPrinted").first();
        await expect(firstCard).toBeVisible();
        const cardSize = await firstCard.boundingBox();
        expect(cardSize?.width).toBeGreaterThanOrEqual(width < 500 ? 43 : 55);
        expect(cardSize?.height).toBeGreaterThanOrEqual(width < 500 ? 55 : 71);
        await expect(
          table.locator(".card.back[data-rank], .card.back[data-suit]"),
        ).toHaveCount(0);
        const body = await p.evaluate(
          () => document.documentElement.scrollWidth,
        );
        expect(body).toBeLessThanOrEqual(width);
        if (game === "stud") {
          await expect(
            table.locator(".studClay img[data-clay-chip]").first(),
          ).toBeVisible();
          await expect
            .poll(() =>
              table
                .locator(".studClay img[data-clay-chip]")
                .first()
                .evaluate((img) => (img as HTMLImageElement).naturalWidth),
            )
            .toBeGreaterThan(100);
          await expect(table.locator(".studClay svg")).toHaveCount(0);
        }
        await table.screenshot({
          path: info.outputPath(game + "-" + width + ".png"),
          animations: "disabled",
        });
      }
    } finally {
      await p.close();
    }
  }
});

test("a confirmed stock card travels once from the playable deck with touch and keyboard, then settles without a duplicate", async ({
  browser,
}) => {
  for (const width of [1440, 390]) {
    const p = await browser.newPage({
      viewport: { width, height: width === 1440 ? 920 : 844 },
      isMobile: width < 500,
      hasTouch: width < 500,
      reducedMotion: "no-preference",
    });
    try {
      await p.addInitScript(() => {
        const run = Element.prototype.animate;
        const paths: string[][] = [];
        const flips: string[][] = [];
        Object.assign(window, { cardFlightProbe: paths, cardFlipProbe: flips });
        Element.prototype.animate = function (...args) {
          const animation = run.apply(this, args);
          if (animation.effect instanceof KeyframeEffect) {
            const frames = animation.effect
              .getKeyframes()
              .map((f) => String(f.transform));
            if (
              this instanceof HTMLElement &&
              this.dataset.cardFlight &&
              this.dataset.motionActive === "draw"
            )
              paths.push(frames);
            if (
              this instanceof HTMLElement &&
              this.parentElement?.dataset.cardFlight &&
              this.parentElement.dataset.motionActive === "draw"
            )
              flips.push(frames);
          }
          return animation;
        };
      });
      await p.goto(solo);
      const table = await begin(p, "one");
      const stock = table.getByRole("button", {
        name: "한 장 뽑기",
        exact: true,
      });
      const played = table.locator(".hand .paper");
      await expect(played).toHaveCount(7);
      if (width === 1440) {
        await stock.focus();
        await expect(stock).toBeFocused();
        await p.keyboard.press("Enter");
      } else await stock.tap();
      await expect(played).toHaveCount(8);
      const reading = () =>
        p.evaluate(() => {
          const refs = window as unknown as Window & {
            cardFlightProbe: string[][];
            cardFlipProbe: string[][];
          };
          return [refs.cardFlightProbe, refs.cardFlipProbe];
        });
      await expect
        .poll(async () => (await reading()).map((rows) => rows.length))
        .toEqual([1, 1]);
      const [[arc], [flip]] = await reading();
      expect(arc).toHaveLength(5);
      expect(arc[2]).toContain("rotateX(4deg)");
      expect(flip[0]).toContain("rotateY(-180deg)");
      expect(flip[2]).toContain("rotateY(-84deg)");
      await expect(table.locator("[data-card-flight]")).toHaveCount(0);
      await expect(table.locator(".tableSeats [data-rank]")).toHaveCount(0);
      await p
        .getByRole("group", { name: "조작할 좌석" })
        .getByRole("button", { name: /차례$/ })
        .click();
      await expect
        .poll(async () => (await reading()).map((rows) => rows.length))
        .toEqual([1, 1]);
    } finally {
      await p.close();
    }
  }
});
