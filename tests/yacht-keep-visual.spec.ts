import { chromium, expect, test } from "@playwright/test";

const preview = "http://127.0.0.1:4318/debug";
type Trace = {
  phase: string;
  committed: boolean;
  changedBay: boolean;
  parkedFirst: boolean;
  firstDieLight: boolean;
  targetDieLight: boolean;
  flatDieVisible: boolean;
};

test("successive keeps never paint a destination ghost before the die starts moving", async ({}, info) => {
  const renderer = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: [
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  });
  try {
    for (const width of [1280, 390]) {
      const touch = width < 400;
      const p = await renderer.newPage({
        viewport: { width, height: touch ? 844 : 1000 },
        isMobile: touch,
        hasTouch: touch,
        reducedMotion: "no-preference",
      });
      try {
        await p.addInitScript(() => {
          const original = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function (
            this: HTMLCanvasElement,
            kind: string,
            options?: object,
          ) {
            return Reflect.apply(original, this, [
              kind,
              kind === "webgl2"
                ? {
                    ...options,
                    failIfMajorPerformanceCaveat: false,
                    preserveDrawingBuffer: true,
                  }
                : options,
            ]);
          } as typeof original;
        });
        await p.goto(preview);
        await p
          .getByRole("checkbox", { name: "다른 좌석 자동 진행" })
          .uncheck();
        await p.getByRole("button", { name: "게임 시작", exact: true }).click();
        const court = p.locator(".diceCourt");
        await court.scrollIntoViewIfNeeded();
        await expect(court).toHaveAttribute("data-dice-renderer", "webgl");
        await p
          .getByRole("button", { name: "주사위 굴리기", exact: true })
          .click();
        const canvas = court.locator("canvas");
        await expect(canvas).toHaveAttribute(
          "data-top-faces",
          /^[1-6](,[1-6]){4}$/,
        );
        await expect(canvas).toHaveAttribute("data-spinning", "");
        const dice = court.locator(".yachtDieControl");
        const tap = (i: number) =>
          touch ? dice.nth(i).tap() : dice.nth(i).click();
        await tap(0);
        await expect(canvas).toHaveAttribute("data-parked", "0");
        await expect(canvas).toHaveAttribute("data-sliding", "");
        await expect(dice.nth(0)).toHaveAttribute("aria-pressed", "true");

        // Observe each canvas draw and React commit, rather than polling an
        // already-settled screenshot. Bay color and WebGL pixels are independent.
        await court.evaluate((node) => {
          const cvs = node.querySelector("canvas")!;
          const [first, target] = Array.from(
            node.querySelectorAll<HTMLElement>(".yachtKeepBay"),
          );
          const face = node.querySelectorAll(".flatDie")[1];
          const unchanged = getComputedStyle(target).backgroundImage;
          const pixel = document.createElement("canvas");
          pixel.width = 20;
          pixel.height = 16;
          const ctx = pixel.getContext("2d", { willReadFrequently: true })!;
          const isIvory = (bay: HTMLElement) => {
            const anchor = bay.querySelector("span")!.getBoundingClientRect();
            const bound = cvs.getBoundingClientRect();
            const x = Math.round(
              ((anchor.x + anchor.width / 2 - bound.x) * cvs.width) /
                bound.width,
            );
            const y = Math.round(
              ((anchor.y + anchor.height * 0.37 - bound.y) * cvs.height) /
                bound.height,
            );
            ctx.clearRect(0, 0, 20, 16);
            ctx.drawImage(cvs, x - 10, y - 8, 20, 16, 0, 0, 20, 16);
            const rgba = ctx.getImageData(0, 0, 20, 16).data;
            for (let i = 0; i < rgba.length; i += 4)
              if (rgba[i] > 125 && rgba[i + 1] > 103 && rgba[i + 3] > 170)
                return true;
            return false;
          };
          const trace: Trace[] = [];
          const watch = new MutationObserver(() => {
            if (!node.isConnected || trace.length > 360)
              return watch.disconnect();
            trace.push({
              phase: cvs.dataset.sliding ?? "",
              committed: target.dataset.occupied === "true",
              changedBay:
                getComputedStyle(target).backgroundImage !== unchanged,
              parkedFirst:
                cvs.dataset.parked?.split(",").includes("0") ?? false,
              firstDieLight: isIvory(first),
              targetDieLight: isIvory(target),
              flatDieVisible: getComputedStyle(face).visibility !== "hidden",
            });
          });
          watch.observe(node, {
            subtree: true,
            attributes: true,
            attributeFilter: [
              "data-sliding",
              "data-occupied",
              "data-arrived",
              "data-parked",
            ],
          });
          Object.assign(window, { keepTrace: trace });
        });
        await tap(1);
        await expect(canvas).toHaveAttribute("data-parked", "0,1");
        await expect(canvas).toHaveAttribute("data-sliding", "");
        const trace = await p.evaluate(
          () => (window as Window & { keepTrace?: Trace[] }).keepTrace!,
        );
        const start = trace.findIndex((frame) =>
          frame.phase.split(",").includes("1"),
        );
        await info.attach("keep-frames-" + width, {
          body: JSON.stringify(trace),
          contentType: "application/json",
        });
        expect(start).toBeGreaterThanOrEqual(0);
        const beforeTravel = trace.slice(0, start + 1);
        expect(
          beforeTravel.some((f) => f.committed && f.changedBay),
          "bay highlight before landing at " + width,
        ).toBe(false);
        expect(
          beforeTravel.slice(0, -1).some((f) => f.targetDieLight),
          "die already drawn at destination at " + width,
        ).toBe(false);
        expect(trace.some((f) => f.firstDieLight)).toBe(true);
        expect(trace.every((f) => f.parkedFirst && !f.flatDieVisible)).toBe(
          true,
        );
        expect(
          trace
            .filter((f) => f.phase.split(",").includes("1"))
            .some((f) => f.changedBay),
        ).toBe(false);
        await expect(court.locator(".yachtKeepBay[data-arrived]")).toHaveCount(
          2,
        );
        await expect(dice.nth(1)).toHaveAttribute(
          "data-visual-location",
          "keep",
        );

        await tap(1);
        await expect(dice.nth(1)).toHaveAttribute(
          "data-visual-location",
          "roll",
        );
        await tap(0);
        await expect(dice.nth(0)).toHaveAttribute(
          "data-visual-location",
          "roll",
        );
        // Let the second confirmed keep overlap the first die's transfer.
        await court.evaluate(async (node) => {
          const buttons =
            node.querySelectorAll<HTMLButtonElement>(".yachtDieControl");
          buttons[0].click();
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => resolve()),
          );
          buttons[1].click();
        });
        await expect(canvas).toHaveAttribute("data-parked", "0,1");
        await expect(court.locator(".yachtKeepBay[data-arrived]")).toHaveCount(
          2,
        );
        await p.emulateMedia({ reducedMotion: "reduce" });
        await expect(canvas).toHaveCount(0);
        await expect(dice.nth(1).locator(".flatDie")).toBeVisible();
        await expect(dice.nth(1)).toHaveAttribute("aria-pressed", "true");
      } finally {
        await p.close();
      }
    }
  } finally {
    await renderer.close();
  }
});
