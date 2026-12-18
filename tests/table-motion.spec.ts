import { chooseOption } from "./table-select-driver.ts";
import { test, expect, chromium } from "@playwright/test";
import type { Page } from "@playwright/test";

const solo = "http://127.0.0.1:4318/debug";
const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });

const start = async (p: Page, game: string) => {
  await chooseOption(p.getByLabel("미리볼 게임"), game);
  await btn(p, "게임 시작").click();
  await expect(p.locator(".play")).toHaveAttribute("data-game", game);
};

test("one rounded WebGL scene reaches all six authoritative top faces and keeps held dice stationary", async ({}, info) => {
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
      viewport: { width: 1280, height: 1050 },
      reducedMotion: "no-preference",
    });
    await page.addInitScript(() => {
      // Run the actual renderer on the isolated Chromium software driver in CI.
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (
        this: HTMLCanvasElement,
        kind: string,
        options?: object,
      ) {
        return Reflect.apply(original, this, [
          kind,
          kind === "webgl2"
            ? { ...options, failIfMajorPerformanceCaveat: false }
            : options,
        ]);
      } as typeof original;
      let next = 0;
      const realValues = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = function (array) {
        // Yacht's isolated dev engine requests one Uint32 only.
        if (array instanceof Uint32Array && array.length === 1) {
          array[0] = next++ % 6;
          return array;
        }
        return realValues(array);
      };
    });
    await page.goto(solo);
    await page.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
    await start(page, "yacht");
    await page.locator(".yachtStation").scrollIntoViewIfNeeded();
    const court = page.locator(".diceCourt");
    await expect(court).toHaveAttribute("data-dice-renderer", "webgl");
    const canvas = court.locator("canvas");
    await expect(canvas).toHaveCount(1);
    await expect(canvas).toHaveAttribute("data-spinning", "");
    await expect(canvas).toHaveAttribute("data-top-faces", "0,0,0,0,0");

    const markSpin = () =>
      canvas.evaluate((el) => {
        el.setAttribute("data-test-spin", "");
        const observer = new MutationObserver(() => {
          const value = el.getAttribute("data-spinning");
          if (!value) return;
          el.setAttribute("data-test-spin", value);
          observer.disconnect();
        });
        observer.observe(el, { attributeFilter: ["data-spinning"] });
      });
    await markSpin();
    await btn(page, "주사위 굴리기").click();
    await expect(canvas).toHaveAttribute("data-test-spin", "0,1,2,3,4");
    await expect(canvas).toHaveAttribute("data-spinning", "");
    await expect(canvas).toHaveAttribute("data-top-faces", "1,2,3,4,5");
    await expect(court.locator("[data-die-slot]").first()).toHaveAttribute(
      "data-result-face",
      "1",
    );

    const die = page.locator(".yachtDieControl").first();
    // Record transient transfers from the rendered canvas instead of sampling
    // after a chain of Playwright IPC and layout queries on a busy GPU.
    const markTransfer = () =>
      canvas.evaluate((el) => {
        el.setAttribute("data-test-slide", "");
        const observer = new MutationObserver(() => {
          if (el.getAttribute("data-sliding") === "0") {
            el.setAttribute("data-test-slide", "0");
            observer.disconnect();
          }
        });
        observer.observe(el, { attributeFilter: ["data-sliding"] });
      });
    const beforeKeep = (await die.boundingBox())!;
    await markTransfer();
    await die.focus();
    await die.press("Space");
    await expect(die).toBeFocused();
    await expect(die).toHaveAttribute("data-die-location", "keep");
    await expect(die).toHaveAttribute("aria-pressed", "true");
    await expect(
      court.locator('.yachtKeepBay[data-occupied="true"]'),
    ).toHaveCount(1);
    await expect(court.locator(".yachtKeepBay")).toHaveCount(5);
    expect((await die.boundingBox())!.y).toBeLessThan(beforeKeep.y - 55);
    await expect(canvas).toHaveAttribute("data-test-slide", "0");
    await expect(canvas).toHaveAttribute("data-sliding", "");
    await expect(canvas).toHaveAttribute("data-parked", "0");
    await expect(canvas).toHaveAttribute("data-top-faces", "1,2,3,4,5");
    const parked = (await die.boundingBox())!;
    const bay = (await court
      .locator('.yachtKeepBay[data-occupied="true"]')
      .boundingBox())!;
    const well = (await court.locator(".yachtRollWell").boundingBox())!;
    expect(parked.y + parked.height / 2).toBeGreaterThan(bay.y);
    expect(parked.y + parked.height / 2).toBeLessThan(bay.y + bay.height);
    expect(parked.y + parked.height).toBeLessThan(well.y);
    const placed = (await court
      .locator('.yachtDieControl[data-die-location="roll"]')
      .first()
      .boundingBox())!;
    expect(placed.y + placed.height / 2).toBeGreaterThan(well.y);
    expect(placed.y + placed.height).toBeLessThan(well.y + well.height);

    await markSpin();
    await btn(page, "다시 굴리기").click();
    await expect(canvas).toHaveAttribute("data-test-spin", "1,2,3,4");
    await expect(canvas).toHaveAttribute("data-parked", "0");
    await expect(canvas).toHaveAttribute("data-spinning", "");
    await expect(canvas).toHaveAttribute("data-top-faces", "1,6,1,2,3");
    expect(Math.abs((await die.boundingBox())!.y - parked.y)).toBeLessThan(1);
    await page
      .locator(".yachtStation")
      .screenshot({ path: info.outputPath("continuous-webgl-yacht.png") });

    await markTransfer();
    await die.press("Space");
    await expect(die).toHaveAttribute("data-die-location", "roll");
    await expect(die).toHaveAttribute("aria-pressed", "false");
    expect(Math.abs((await die.boundingBox())!.y - beforeKeep.y)).toBeLessThan(
      1,
    );
    await expect(canvas).toHaveAttribute("data-test-slide", "0");
    await expect(canvas).toHaveAttribute("data-sliding", "");
    await expect(canvas).toHaveAttribute("data-parked", "");
    await expect(canvas).toHaveAttribute("data-top-faces", "1,6,1,2,3");

    await page
      .getByRole("group", { name: "조작할 좌석" })
      .getByRole("button", { name: "망고" })
      .click();
    await expect(canvas).toHaveAttribute("data-spinning", "");
    await expect(canvas).toHaveAttribute("data-top-faces", "1,6,1,2,3");

    await canvas.evaluate((el) =>
      el.dispatchEvent(new Event("webglcontextlost", { cancelable: true })),
    );
    await expect(court).toHaveAttribute("data-dice-renderer", "flat");
    await expect(court.locator("canvas")).toHaveCount(0);
    await expect(
      court.locator("[data-result-face='6'] .flatDie circle"),
    ).toHaveCount(6);
    await expect(court.locator(".flatDie").first()).toBeVisible();
  } finally {
    await renderer.close();
  }
});

test("mobile without WebGL and reduced-motion clients use clean flat pips and can keep", async ({
  browser,
}, info) => {
  const phone = await browser.newPage({
    viewport: { width: 320, height: 670 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "no-preference",
  });
  await phone.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      kind: string,
      options?: object,
    ) {
      return kind === "webgl2"
        ? null
        : Reflect.apply(original, this, [kind, options]);
    } as typeof original;
  });
  await phone.goto(solo);
  await start(phone, "yacht");
  await btn(phone, "주사위 굴리기").tap();
  const court = phone.locator(".diceCourt");
  await expect(court).toHaveAttribute("data-dice-renderer", "flat");
  await expect(court.locator(".flatDie")).toHaveCount(5);
  await expect(court.locator(".flatDie").first()).toBeVisible();
  const die = phone.locator(".yachtDieControl").first();
  const relativeY = () =>
    die.evaluate(
      (el) =>
        el.getBoundingClientRect().top -
        el.closest(".yachtPlayTray")!.getBoundingClientRect().top,
    );
  const rollY = await relativeY();
  await die.tap();
  await expect(die).toHaveAttribute("aria-pressed", "true");
  await expect(die).toHaveAttribute("data-die-location", "keep");
  expect(await relativeY()).toBeLessThan(rollY - 43);
  await expect(
    court.locator('.yachtKeepBay[data-occupied="true"]'),
  ).toHaveCount(1);
  await die.tap();
  await expect(die).toHaveAttribute("aria-pressed", "false");
  expect(Math.abs((await relativeY()) - rollY)).toBeLessThan(2);
  await phone.emulateMedia({ reducedMotion: "reduce" });
  await expect(court.locator("canvas")).toHaveCount(0);
  await expect(court.locator(".diceToken").first()).toHaveCSS(
    "animation-name",
    "none",
  );
  expect(
    await phone.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await phone
    .locator(".yachtStation")
    .screenshot({ path: info.outputPath("flat-mobile-yacht.png") });
  await phone.close();

  for (const mode of ["reduce", "low-memory"] as const) {
    const fallback = await browser.newPage({
      reducedMotion: mode === "reduce" ? "reduce" : "no-preference",
    });
    if (mode === "low-memory")
      await fallback.addInitScript(() =>
        Object.defineProperty(navigator, "deviceMemory", { value: 2 }),
      );
    const files: string[] = [];
    fallback.on("request", (r) => files.push(r.url()));
    await fallback.goto(solo);
    await start(fallback, "yacht");
    await btn(fallback, "주사위 굴리기").click();
    await expect(fallback.locator(".diceCourt canvas")).toHaveCount(0);
    await expect(fallback.locator(".flatDie").first()).toBeVisible();
    expect(files.some((url) => url.includes("dice-court-webgl"))).toBe(false);
    await fallback.close();
  }
});

type Trace = { kind?: string; frame: string; length: number; get: string };
const trace = (p: Page) =>
  p.evaluate(() => (window as unknown as { motionTrace: Trace[] }).motionTrace);

test("cards travel from the real hand, board pieces from the last square; no transfer on seat switch", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 1160 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    const target = window as unknown as { motionTrace: Trace[] };
    target.motionTrace = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      const el = this as HTMLElement;
      const record = Array.isArray(frames) ? frames[0] : undefined;
      if (el.closest(".felt") && record)
        target.motionTrace.push({
          kind: el.closest<HTMLElement>("[data-flight]")?.dataset.flight,
          frame: String(record.transform),
          length: Array.isArray(frames) ? frames.length : 0,
          get: el.className,
        });
      return animate.call(this, frames, options);
    };
  });
  await page.goto(solo);
  await page.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
  await start(page, "sevens");
  await expect
    .poll(async () =>
      (await trace(page)).some(
        (x) => x.kind === "deal" && x.get === "motionCardPlane",
      ),
    )
    .toBe(true);
  const count = (await trace(page)).length;
  await page
    .getByRole("group", { name: "조작할 좌석" })
    .getByRole("button", { name: /차례/ })
    .click();
  expect((await trace(page)).length).toBe(count);
  const card = page.locator(".hand .paper:enabled").first();
  await expect(card).toHaveAttribute("aria-label", "♦7");
  await card.click();
  await expect(page.locator(".lanes .laid .card")).toHaveCount(1);
  await expect
    .poll(async () =>
      (await trace(page)).some(
        (x) => x.kind === "play" && /translate3d\(.+px,.+px,0\)/.test(x.frame),
      ),
    )
    .toBe(true);

  await start(page, "chess");
  await page.locator('[data-square="e2"]').click();
  await page.locator('[data-square="e4"]').click();
  await expect(page.locator('[data-square="e4"] .man')).toHaveCount(1);
  await expect
    .poll(async () =>
      (await trace(page)).some(
        (x) => x.kind === "pawn" && /translate3d\(0px,[1-9]/.test(x.frame),
      ),
    )
    .toBe(true);

  await page.emulateMedia({ reducedMotion: "reduce" });
  const before = (await trace(page)).length;
  await page
    .getByRole("group", { name: "조작할 좌석" })
    .getByRole("button", { name: /차례/ })
    .click();
  await page.locator('[data-square="e7"]').click();
  await page.locator('[data-square="e5"]').click();
  await expect(page.locator('[data-square="e5"] .man')).toHaveCount(1);
  expect((await trace(page)).length).toBe(before);
});
