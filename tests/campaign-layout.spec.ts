import { test, expect, type Page } from "@playwright/test";
import { chooseOption } from "./table-select-driver.ts";

test.use({
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--disable-gpu", "--disable-webgl"],
  },
  reducedMotion: "reduce",
});
const sizes = [
  [1152, 768],
  [1280, 720],
  [1440, 900],
  [1744, 1350],
  [1920, 1080],
  [2560, 1080],
];
async function measurements(page: Page) {
  return page.evaluate(() => {
    const rect = (s: string) => {
      const el = document.querySelector(s)!;
      const r = el.getBoundingClientRect();
      return {
        top: r.top,
        bottom: r.bottom,
        width: r.width,
        left: r.left,
        right: r.right,
      };
    };
    const control = document.querySelector(
      ".journeySpinnerReady, .nightCenterRoll",
    );
    const r = control?.getBoundingClientRect();
    return {
      viewport: { w: innerWidth, h: innerHeight },
      overflow: document.documentElement.scrollWidth - innerWidth,
      dock: rect(".journeyActionBar, .nightCommandDock"),
      map: rect(".journeyMap, .nightMarketMap"),
      table: rect(".journeyCityTable, .nightMarketTable"),
      control: r && {
        top: r.top,
        bottom: r.bottom,
        hit: control!.contains(
          document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
        ),
      },
      text: [
        ...document.querySelectorAll(
          ".journeyCityTable h2,.nightCommandTitle,.journeyNow strong,.nightWalletBalance strong",
        ),
      ].map((n) => parseFloat(getComputedStyle(n).fontSize)),
    };
  });
}
for (const [game, count] of [
  ["world-trip", 5],
  ["journey", 6],
] as const) {
  test(`${game}: actual debug entry max seats normal and native-fullscreen layout`, async ({
    page,
  }, info) => {
    test.setTimeout(180000);
    await page.setViewportSize({ width: 1152, height: 768 });
    await page.goto("http://127.0.0.1:4498/debug");
    await page.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
    await chooseOption(
      page.getByRole("combobox", { name: "미리볼 게임" }),
      game,
    );
    await chooseOption(page.getByRole("combobox", { name: "플레이 인원" }), {
      label: count + "명",
    });
    await page.getByRole("button", { name: "게임 시작", exact: true }).click();
    await expect(
      page.locator(
        game === "journey"
          ? ".journeyCity[data-renderer=fallback]"
          : ".nightWorld[data-market-3d=fallback]",
      ),
    ).toBeVisible();
    if (game === "journey")
      await page.locator('[data-journey-choice="journeyPath:A"]').click();
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      for (const full of [false, true]) {
        if (full) {
          await page
            .getByRole("button", { name: "전체 화면", exact: true })
            .click();
          await expect(page.locator(".roomStage")).toHaveAttribute(
            "data-fullscreen",
            "native",
          );
        }
        // Normal preview may have setup controls above the game. This is a
        // deliberate scroll to the game, never automatic scrolling to an action.
        else {
          await page.waitForTimeout(200);
          await page
            .locator(".roomStage")
            .evaluate((el) => el.scrollIntoView({ block: "start" }));
        }
        await page.waitForTimeout(200);
        const m = await measurements(page);
        console.log(game, `${width}x${height}`, full ? "native" : "normal", m);
        await page.screenshot({
          path: info.outputPath(
            `${game}-${width}x${height}-${full ? "native" : "normal"}.png`,
          ),
        });
        expect(m.overflow).toBeLessThanOrEqual(1);
        expect(m.dock.bottom).toBeLessThanOrEqual(height + 1);
        expect(m.map.right).toBeLessThanOrEqual(width);
        expect(m.table.width).toBeGreaterThan(
          full ? width * 0.9 : Math.min(width * 0.9, 1700),
        );
        expect(m.text.every((n) => n <= 34)).toBe(true);
        expect(m.control?.hit).toBe(true);
        if (full)
          await page
            .getByRole("button", { name: "전체 화면 종료", exact: true })
            .click();
      }
    }
  });
}
