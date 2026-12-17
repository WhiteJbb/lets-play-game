import { chromium, expect, test } from "@playwright/test";

const preview = "http://127.0.0.1:4318/debug";
type Trace = {
  phase: string;
  committed: boolean;
  changedBay: boolean;
  parkedFirst: boolean;
  firstLocation: string;
  targetLocation: string;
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

        // Observe canvas frame markers and React commits, rather than sampling
        // an already-settled screenshot or stalling the software GPU with readback.
        await court.evaluate((node) => {
          const cvs = node.querySelector("canvas")!;
          const [, target] = Array.from(
            node.querySelectorAll<HTMLElement>(".yachtKeepBay"),
          );
          const face = node.querySelectorAll(".flatDie")[1];
          const unchanged = getComputedStyle(target).backgroundImage;
          const controls =
            node.querySelectorAll<HTMLElement>(".yachtDieControl");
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
              firstLocation: controls[0].dataset.visualLocation ?? "",
              targetLocation: controls[1].dataset.visualLocation ?? "",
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
              "data-visual-location",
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
        expect(
          start,
          width + "px: " + JSON.stringify(trace.slice(0, 6)),
        ).toBeGreaterThanOrEqual(0);
        const beforeTravel = trace.slice(0, start + 1);
        expect(
          beforeTravel.some((f) => f.committed && f.changedBay),
          "bay highlight before landing at " + width,
        ).toBe(false);
        expect(
          beforeTravel.slice(0, -1).some((f) => f.targetLocation === "keep"),
          "die already drawn at destination at " + width,
        ).toBe(false);
        expect(trace.every((f) => f.firstLocation === "keep")).toBe(true);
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
