import { test, expect } from "@playwright/test";
import { chooseOption } from "./table-select-driver.ts";

const preview =
  process.env.CLASSIC_PREVIEW_URL ?? "http://127.0.0.1:4318/debug";
const games = ["gomoku", "chess", "janggi", "domino", "yut", "yacht", "liar"];
const boards: Record<string, string> = {
  gomoku: ".woodGrid",
  chess: ".woodRim",
  janggi: ".woodRim",
  yut: ".yutCourse",
  domino: ".dominoScene",
  yacht: ".yachtScorebook",
  liar: ".liarScene",
};
for (const game of games)
  test(`${game}: PC readability, normal and native fullscreen`, async ({
    browser,
  }, info) => {
    const p = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      screen: { width: 1280, height: 720 },
      reducedMotion: "reduce",
    });
    const errors: string[] = [];
    p.on("pageerror", (e) => errors.push(e.message));
    try {
      await p.goto(preview);
      await p.getByLabel("다른 좌석 자동 진행").uncheck();
      await chooseOption(
        p.getByRole("combobox", { name: "미리볼 게임", exact: true }),
        game,
      );
      if (["yacht", "liar"].includes(game))
        await chooseOption(
          p.getByRole("combobox", { name: "플레이 인원", exact: true }),
          "6",
        );
      else if (game === "yut" || game === "domino")
        await chooseOption(
          p.getByRole("combobox", { name: "플레이 인원", exact: true }),
          "4",
        );
      if (["chess", "gomoku"].includes(game))
        await chooseOption(
          p.getByRole("combobox", {
            name: game === "chess" ? "체스 제한 시간" : "오목 제한 시간",
            exact: true,
          }),
          "15+10",
        );
      await p.getByRole("button", { name: "게임 시작", exact: true }).click();
      await p.locator(boards[game]).waitFor();
      await p.evaluate(() => document.fonts.ready);
      await p.waitForLoadState("networkidle");
      const metrics = [];
      for (const [width, height] of [
        [1280, 720],
        [1920, 1080],
      ]) {
        await p.setViewportSize({ width, height });
        for (const full of [false, true]) {
          if (full)
            await p
              .getByRole("button", { name: "전체 화면", exact: true })
              .click();
          await p.waitForTimeout(300);
          if (!full)
            await p
              .locator(".roomStage")
              .evaluate((n) => n.scrollIntoView({ block: "start" }));
          await expect(p.locator(".roomStage")).toHaveAttribute(
            "data-fullscreen",
            full ? "native" : "normal",
          );
          await expect(p.locator(".play")).toHaveAttribute("data-game", game);
          if (full)
            expect(await p.evaluate(() => !!document.fullscreenElement)).toBe(
              true,
            );
          await p.screenshot({
            path: info.outputPath(`${width}-${full ? "full" : "window"}.png`),
          });
          const board = p.locator(boards[game]);
          await expect
            .soft(board, `${game} ${width} ${full} board`)
            .toBeInViewport({ ratio: 1 });
          const metric = await p.locator(".roomStage").evaluate((stage) => ({
            overflow: stage.scrollWidth - stage.clientWidth,
            clocks: [...stage.querySelectorAll(".chessClockFace")].map((el) => {
              const r = el.getBoundingClientRect();
              const time = el.querySelector("time")!;
              return {
                x: r.x,
                y: r.y,
                w: r.width,
                h: r.height,
                timeFits: time.scrollWidth <= time.clientWidth + 1,
              };
            }),
            notes: [
              ...stage.querySelectorAll(".duelNotation .positionHelp"),
            ].map((el) => ({
              height: el.getBoundingClientRect().height,
              lineHeight: parseFloat(getComputedStyle(el).lineHeight),
              fits: el.scrollWidth <= el.clientWidth + 1,
            })),
            yutTallies: [...stage.querySelectorAll(".yutHome > div")].map(
              (el) => el.scrollWidth <= el.clientWidth + 1,
            ),
            decorativePhoto: getComputedStyle(
              stage.querySelector(".tableBody")!,
              "::before",
            ).content,
          }));
          metrics.push({ game, width, height, full, ...metric });
          expect.soft(metric.overflow).toBeLessThanOrEqual(1);
          for (const clock of metric.clocks)
            expect.soft(clock.timeFits, "clock digits fit one line").toBe(true);
          for (const tally of metric.yutTallies)
            expect.soft(tally, "Yut team tally fits").toBe(true);
          if (game === "chess" || game === "gomoku") {
            expect(metric.clocks).toHaveLength(2);
            expect
              .soft(
                Math.abs(metric.clocks[0].y - metric.clocks[1].y),
                "clocks remain paired horizontally",
              )
              .toBeLessThanOrEqual(1);
          }
          for (const note of metric.notes) {
            expect
              .soft(note.fits, "notation instruction stays inside rail")
              .toBe(true);
            expect
              .soft(note.height, "instruction is not a thin vertical column")
              .toBeLessThanOrEqual(note.lineHeight * 2 + 1);
          }
          if (["gomoku", "chess", "janggi", "yut"].includes(game))
            expect.soft(metric.decorativePhoto).toBe("none");
          if (full)
            await p
              .getByRole("button", { name: "전체 화면 종료", exact: true })
              .click();
        }
      }
      await info.attach("readability-measurements", {
        body: JSON.stringify(metrics, null, 2),
        contentType: "application/json",
      });
      expect(errors).toEqual([]);
    } finally {
      await p.close();
    }
  });
