import { chooseOption } from "./table-select-driver.ts";
import { swipeYut } from "./yut-input.ts";
import { test, expect, chromium } from "@playwright/test";
import type { Page } from "@playwright/test";

const solo = "http://127.0.0.1:4318/debug";
const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
async function start(p: Page) {
  await p.goto(solo);
  await p.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
  await chooseOption(p.getByLabel("미리볼 게임"), "yut");
  await btn(p, "게임 시작").click();
}

function seed() {
  let index = 0;
  const picks = [0, 1, 2, 0, 5, 4, 3, 5, 0, 4, 1, 5];
  const original = crypto.getRandomValues.bind(crypto);
  crypto.getRandomValues = function (values) {
    // The solo engine uses the server rules with a browser random source.
    if (
      values instanceof Uint32Array &&
      values.length === 1 &&
      index < picks.length
    ) {
      values[0] = picks[index++];
      return values;
    }
    return original(values);
  };
}

test("3D Yut throws, lands all matching server faces and stays mounted across revisions", async ({}, info) => {
  const renderer = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: [
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  });
  try {
    const page = await renderer.newPage({
      viewport: { width: 1440, height: 920 },
      reducedMotion: "no-preference",
    });
    await page.addInitScript(seed);
    const requests: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("yut-throw-webgl")) requests.push(r.url());
    });
    await page.goto(solo);
    await expect(page.getByLabel("미리볼 게임")).toBeVisible();
    expect(requests).toEqual([]);
    await start(page);
    const tray = page.locator(".yutThrow"),
      canvas = tray.locator("canvas");
    await tray.scrollIntoViewIfNeeded();
    await expect(tray).toHaveAttribute("data-yut-renderer", "webgl");
    await expect(canvas).toHaveAttribute("data-yut-phase", "settled");
    await canvas.evaluate((el) => {
      let tosses = 0;
      el.setAttribute("data-test-canv", "stable");
      el.setAttribute("data-test-tosses", "0");
      const observer = new MutationObserver(() => {
        const phase = el.getAttribute("data-yut-phase");
        if (
          phase === "throw" &&
          el.getAttribute("data-test-phase") !== "throw"
        ) {
          el.setAttribute("data-test-tosses", String(++tosses));
        }
        el.setAttribute("data-test-phase", phase ?? "");
      });
      observer.observe(el, { attributeFilter: ["data-yut-phase"] });
    });
    let toss = 0;
    for (const [faces, name] of [
      ["1111", "윷"],
      ["0000", "모"],
      ["1010", "개"],
    ]) {
      await swipeYut(page);
      await expect(canvas).toHaveAttribute("data-test-tosses", String(++toss));
      await expect(canvas).toHaveAttribute("data-yut-facing", faces);
      await expect(tray.locator("..")).toContainText(name);
      expect(
        await tray
          .locator("[data-stick-face]")
          .evaluateAll((nodes) =>
            nodes.map((n) => n.getAttribute("data-stick-face")).join(""),
          ),
      ).toEqual(faces);
      await expect(canvas).toHaveAttribute("data-test-canv", "stable");
    }
    expect(requests).toHaveLength(1);
    await page.getByRole("button", { name: "개 2칸", exact: true }).click();
    await page.getByRole("button", { name: /새 말 꺼내기/ }).click();
    await expect(page.locator(".yutRouteInk")).toHaveCount(1);
    await page.screenshot({
      path: info.outputPath("yut-throw-webgl-1440.png"),
      animations: "disabled",
      fullPage: true,
      timeout: 18000,
    });
    await page.locator('[data-motion-square="yut2"]').click();
    await expect(
      page.locator('[data-motion-square="yut2"] .bluePawn'),
    ).toBeVisible();
    await expect(canvas).toHaveAttribute("data-test-canv", "stable");
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(390);
    await page.screenshot({
      path: info.outputPath("yut-throw-webgl-390.png"),
      animations: "disabled",
      fullPage: true,
      timeout: 18000,
    });
    await canvas.evaluate((el) =>
      el.dispatchEvent(new Event("webglcontextlost", { cancelable: true })),
    );
    await expect(tray).toHaveAttribute("data-yut-renderer", "flat");
    await expect(canvas).toHaveCount(0);
    await expect(tray.locator("i.flatStick")).toHaveCount(2);
  } finally {
    await renderer.close();
  }
});

test("Yut uses four useful flat sticks and reachable controls on reduced-motion phones", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(seed);
  const renderer: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("yut-throw-webgl")) renderer.push(r.url());
  });
  await start(page);
  const tray = page.locator(".yutThrow");
  await expect(tray).toHaveAttribute("data-yut-renderer", "flat");
  await expect(tray.locator("canvas")).toHaveCount(0);
  await swipeYut(page);
  await expect(tray.locator("i.flatStick")).toHaveCount(4);
  await swipeYut(page);
  await expect(tray.locator("i.roundStick")).toHaveCount(4);
  await swipeYut(page);
  await expect(tray).toHaveAttribute("aria-label", "평평한 면 2개");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  expect(renderer).toEqual([]);
  await page
    .locator(".play")
    .screenshot({ path: info.outputPath("yut-flat-320.png") });
});
