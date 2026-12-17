import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

const solo = "http://127.0.0.1:4318/debug";
const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });

const start = async (p: Page, game: string) => {
  await p.getByLabel("미리볼 게임").selectOption(game);
  await btn(p, "게임 시작").click();
  await expect(p.locator(".play")).toHaveAttribute("data-game", game);
};

test("real 3D dice land on their authoritative faces; kept dice do not tumble", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto(solo);
  await start(page, "yacht");
  await expect(page.locator(".diceCube")).toHaveCount(0);
  await btn(page, "주사위 굴리기").click();
  await expect(page.locator(".diceCube")).toHaveCount(5);
  await expect(page.locator(".diceCube").first()).toHaveCSS(
    "animation-name",
    "dice-spin",
  );
  await expect(page.locator(".diceFace")).toHaveCount(30);
  const settle = async () =>
    page.locator(".depthDie").evaluateAll((nodes) =>
      nodes
        .map((node) => {
          const cube = node.querySelector(".diceCube")!;
          const cubeMatrix = new DOMMatrixReadOnly(
            getComputedStyle(cube).transform,
          );
          const all = [...cube.querySelectorAll(".diceFace")].map((face) => {
            const combined = cubeMatrix.multiply(
              new DOMMatrixReadOnly(getComputedStyle(face).transform),
            );
            return {
              n: Number((face as HTMLElement).dataset.dieFace),
              front: combined.m33,
            };
          });
          all.sort((a, b) => b.front - a.front);
          return {
            expected: Number((node as HTMLElement).dataset.resultFace),
            front: all[0].n,
          };
        })
        .every((die) => die.front === die.expected),
    );
  await expect.poll(settle).toBe(true);
  const first = page.locator(".dice .depthDie").first();
  const old = await first.getAttribute("data-result-face");
  await page.locator(".dice button").first().click();
  await btn(page, "다시 굴리기").click();
  await expect(first).toHaveAttribute("data-result-face", old!);
  await expect(first).toHaveAttribute("data-rolling", "false");
  await expect(page.locator(".dice .depthDie[data-rolling=true]")).toHaveCount(
    4,
  );
  await expect.poll(settle).toBe(true);
  await page
    .locator(".yachtStation")
    .screenshot({ path: info.outputPath("settled-3d-yacht.png") });
});

test("320px mobile dice honor both unsupported capability and reduced motion", async ({
  browser,
}, info) => {
  const phone = await browser.newPage({
    viewport: { width: 320, height: 670 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "no-preference",
  });
  await phone.addInitScript(() => {
    const original = CSS.supports;
    CSS.supports = (property: string, value?: string) =>
      property === "transform-style"
        ? false
        : value === undefined
          ? original(property)
          : original(property, value);
  });
  await phone.goto(solo);
  await start(phone, "yacht");
  await btn(phone, "주사위 굴리기").tap();
  await expect(phone.locator(".depthDie[data-depth=false]")).toHaveCount(5);
  await expect(phone.locator(".diceCube")).toHaveCount(0);
  await expect(phone.locator(".flatDie").first()).toBeVisible();
  await phone.emulateMedia({ reducedMotion: "reduce" });
  await expect(phone.locator(".depthDie").first()).toHaveCSS(
    "animation-name",
    "none",
  );
  await expect(phone.locator(".flatDie").first()).toBeVisible();
  await expect(phone.locator(".dice .depthDie")).toHaveCount(5);
  expect(
    await phone.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320);
  await phone
    .locator(".yachtStation")
    .screenshot({ path: info.outputPath("flat-mobile-yacht.png") });
  await phone.close();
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
