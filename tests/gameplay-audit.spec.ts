import { chooseOption } from "./table-select-driver.ts";
import { prepareOldMaid } from "./old-maid-input.ts";
import { swipeYut } from "./yut-input.ts";
import { test, expect, type Page, type Locator } from "@playwright/test";
import { ids } from "../shared/games.ts";
import type { Id } from "../shared/games.ts";

const solo = "http://127.0.0.1:4318/debug";
const button = (p: Page, name: string | RegExp) =>
  p.getByRole("button", { name, exact: typeof name === "string" });
const suit = (p: Page) => p.getByRole("group", { name: "다음에 낼 카드 무늬" });
const scene = {
  journey: ".journeyCityTable",
  yacht: ".yachtStation",
  one: ".oneCircle",
  stud: ".studScene",
  blackjack: ".blackjackScene",
  liar: ".liarScene",
  gomoku: ".woodGrid",
  hearts: ".heartScene",
  sevens: ".sevenScene",
  eights: ".switchEight",
  domino: ".dominoScene",
  yut: ".yutArea",
  "world-trip": ".nightMarketTable",
  oldmaid: ".maidStage",
  chess: ".chessFrame",
  janggi: ".janggiFrame",
} satisfies Record<Id, string>;

async function plainContrast(controls: Locator) {
  return controls.evaluateAll((elements) => {
    type RGB = [number, number, number, number];
    const rgb = (s: string): RGB => {
      const v = s.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0];
      return [v[0], v[1], v[2], v[3] ?? 1];
    };
    const over = (top: RGB, below: RGB): RGB => [
      top[0] * top[3] + below[0] * (1 - top[3]),
      top[1] * top[3] + below[1] * (1 - top[3]),
      top[2] * top[3] + below[2] * (1 - top[3]),
      1,
    ];
    const linear = (c: number) =>
      c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    const luma = (v: RGB) =>
      0.2126 * linear(v[0] / 255) +
      0.7152 * linear(v[1] / 255) +
      0.0722 * linear(v[2] / 255);
    return elements.flatMap((el) => {
      const firstStyle = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      if (!rect.height || !rect.width || firstStyle.visibility !== "visible")
        return [];
      const isSelect = el instanceof HTMLSelectElement;
      const name = isSelect
        ? el.closest("label")?.textContent?.trim().slice(0, 25)
        : el.textContent?.trim();
      if (!name || !/[\p{L}\p{N}]/u.test(name)) return [];
      const colors: RGB[] = [];
      for (let e: Element | null = el; e; e = e.parentElement) {
        const css = getComputedStyle(e);
        // Do not infer a solid background through a textured or painted surface.
        if (css.backgroundImage !== "none") return [];
        const v = rgb(css.backgroundColor);
        if (v[3] > 0) colors.push(v);
        if (v[3] === 1) break;
      }
      if (!colors.length || colors[colors.length - 1][3] !== 1) return [];
      let bg = colors.pop()!;
      while (colors.length) bg = over(colors.pop()!, bg);
      const a = luma(bg),
        b = luma(over(rgb(firstStyle.color), bg));
      return [
        {
          name,
          ratio: Number(
            ((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toFixed(2),
          ),
        },
      ];
    });
  });
}
const textControls =
  ".journeyCommands button:enabled,.journeyDecisionModal[open] [data-journey-command]:enabled,.journeySpinnerReady:not([aria-disabled=true]),.nightCommandDock button:enabled,.nightCommandDock select:enabled,.cardStockAction:enabled,.dock button:enabled,.dock select:enabled,.suitTile:enabled,.sheet tbody button:enabled,.throwPanel button:enabled,.promotion button:enabled,.endChoices button:enabled";

async function actor(p: Page) {
  await p
    .getByRole("group", { name: "조작할 좌석" })
    .getByRole("button", { name: /차례$/ })
    .click();
}
async function auditStep(p: Page, id: Id, measure: () => Promise<void>) {
  if (id === "journey") {
    await p.locator('[data-journey-choice="journeyPath:A"]').click();
    await measure();
    const roll = button(p, "회전판 돌리기");
    if (!(await roll.isVisible()))
      await p.getByRole("button", { name: /망고 · 차례$/ }).click();
    await roll.click();
    await measure();
    return;
  }
  const tapCell = async (from: string, to: string) => {
    await p.locator('[data-square="' + from + '"]').click();
    await expect(p.locator('[data-square="' + to + '"]')).toHaveClass(/target/);
    await p.locator('[data-square="' + to + '"]').click();
    await expect(p.locator('[data-square="' + to + '"] .man')).toHaveCount(1);
  };
  if (id === "yacht") {
    await button(p, "주사위 굴리기").click();
    await p.locator(".dice button").first().click();
    await expect(p.locator(".dice button").first()).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await measure();
    await button(p, /^자유 선택 .*점$/).click();
  } else if (id === "liar") {
    const qty = p.locator(".bid [role=combobox]").first(),
      face = p.locator(".bid [role=combobox]").last();
    await chooseOption(qty, "3");
    await chooseOption(face, "bid:3:4");
    await measure();
    await button(p, "선언").click();
    await expect(p.locator(".bidSlate")).toContainText("4가 3개 이상");
    await actor(p);
    await measure();
    await button(p, "도전!").click();
    await expect(
      p.locator(".liarScene .reveals [aria-label$=' 눈']"),
    ).toHaveCount(10);
  } else if (id === "stud") {
    await expect(p.locator(".tableSeats .card.back")).toHaveCount(2);
    await actor(p);
    await button(p, /레이즈/).click();
    await actor(p);
    await measure();
    await button(p, /^콜 /).click();
    await expect(p.locator(".streetTrack [aria-current=step]")).toHaveText("4");
  } else if (id === "blackjack") {
    for (let i = 0; i < 5 && (await p.locator(".winner").count()); i++)
      await button(p, "다음 판").click();
    await expect(p.locator(".tableSeats .card.back").first()).toBeVisible();
    await expect(p.locator(".tableSeats .card[data-rank]")).toHaveCount(0);
    for (let i = 0; i < 2 && !(await p.locator(".winner").count()); i++) {
      await actor(p);
      await measure();
      const rev = await p
        .locator("main[data-revision]")
        .getAttribute("data-revision");
      await button(p, "그만 받기").click();
      await expect(p.locator("main[data-revision]")).not.toHaveAttribute(
        "data-revision",
        rev!,
      );
    }
    await expect(p.locator(".winner")).toBeVisible();
    await expect(p.locator(".tableSeats .card.back")).toHaveCount(0);
    await expect(
      p.locator(".tableSeats .card[data-rank]").first(),
    ).toBeVisible();
  } else if (id === "hearts" || id === "sevens") {
    for (let i = 0; i < (id === "hearts" ? 4 : 1); i++) {
      await actor(p);
      await p.locator(".hand .paper:enabled").first().click();
    }
    if (id === "hearts")
      await expect(p.locator(".trickWell[data-gained=true]")).toHaveCount(1);
    else
      await expect(p.locator(".lanes .laid[data-anchor=true]")).toHaveCount(1);
  } else if (id === "domino") {
    await p.locator(".bones button:enabled").first().click();
    await expect(p.locator(".chain .bone")).toHaveCount(1);
    await actor(p);
    await measure();
    const tile = p.locator(".bones button:enabled").first();
    if (await tile.count()) {
      await tile.click();
      if (await p.locator(".endChoices button").count()) {
        await measure();
        await p.locator(".endChoices button").last().click();
      }
      await expect(p.locator(".chain .bone")).toHaveCount(2);
    }
  } else if (id === "gomoku") {
    const center = button(p, "8열 8행");
    await expect(p.locator('.woodGrid [tabindex="0"]')).toHaveCount(1);
    await center.focus();
    await p.keyboard.press("ArrowRight");
    await expect(button(p, "9열 8행")).toBeFocused();
    await p.keyboard.press("ArrowLeft");
    await expect(center).toBeFocused();
    await p.keyboard.press("Enter");
    await expect(p.locator(".woodGrid [data-hit=true] i")).toHaveCount(1);
    await actor(p);
    await expect(button(p, "8열 8행 · 흑돌")).toBeDisabled();
    await button(p, "8열 9행").click();
    await expect(p.locator(".woodGrid [data-hit=true] i.white")).toHaveCount(1);
  } else if (id === "chess") {
    await tapCell("e2", "e4");
    await actor(p);
    await tapCell("e7", "e5");
  } else if (id === "janggi") {
    await tapCell("a4", "a5");
    await actor(p);
    await button(p, "한 수 쉼").click();
    await actor(p);
    await measure();
    await button(p, "한 수 쉼 · 무승부").click();
    await expect(p.locator(".winner")).toContainText("무승부");
  } else if (id === "yut") {
    while (
      (await p.locator(".fieldTop strong").textContent())?.includes("던지세요")
    )
      await swipeYut(p);
    await button(p, /^새 말 꺼내기/).click();
    await measure();
    await p.locator(".yutChoices button").first().click();
    await expect(p.locator(".yutBoard .bluePawn")).toHaveCount(1);
  } else if (id === "world-trip") {
    await button(p, "주사위 굴리기").click();
    await expect(p.locator(".nightCommandDock")).toBeVisible();
    await expect(p.locator("[data-night-cash]")).toHaveText(/원$/);
    await measure();
    const skip = p.locator('[data-market-choice="marketSkip"]');
    if (await skip.count()) await skip.click();
  } else if (id === "oldmaid") {
    await prepareOldMaid([p], true);
    await actor(p);
    await expect(p.locator(".maidFan .card")).not.toHaveCount(0);
    await expect(
      p.locator(".maidFan [data-rank],.tableSeats [data-rank]"),
    ).toHaveCount(0);
    await p.locator(".maidFan button").first().click();
    await expect(p.locator(".privateReceipt")).toContainText("내가 뽑은 카드");
  } else {
    // When no natural wild was dealt, rotate an automated turn. This is
    // real engine input (no synthetic DOM state). A deterministic fixture
    // for both effective colors and reconnect also runs in suit-picker.spec.
    for (let i = 0; i < 36; i++) {
      if (await p.locator(".winner").count()) break;
      if (
        (await p.locator(".fieldTop strong").textContent())?.includes(
          "무늬 선택",
        )
      ) {
        await actor(p);
        await expect(suit(p).getByRole("button")).toHaveCount(4);
        await measure();
        await button(p, "다이아몬드").click();
        await expect(p.locator(".suitRouting [data-suit='1']")).toHaveAttribute(
          "data-on",
          "true",
        );
        break;
      }
      await button(p, "한 수 자동 진행").click();
    }
  }
}
test.describe.configure({ mode: "parallel" });
for (const [width, height] of [
  [1280, 900],
  [390, 844],
  [320, 700],
]) {
  test(
    "all " +
      ids.length +
      " gameplay scenes and contrasting actions at " +
      width +
      "px",
    async ({ browser }, info) => {
      test.setTimeout(145000);
      const p = await browser.newPage({
        viewport: { width, height },
        isMobile: width < 700,
        hasTouch: width < 700,
      });
      const errors: string[] = [];
      p.on("pageerror", (e) => errors.push(e.message));
      const report: { id: Id; name: string; ratio: number }[] = [];
      try {
        if (width < 700)
          await p.addInitScript(() => {
            Object.defineProperty(Element.prototype, "requestFullscreen", {
              configurable: true,
              value: undefined,
            });
          });
        await p.goto(solo);
        await p
          .getByRole("checkbox", { name: "다른 좌석 자동 진행" })
          .uncheck();
        for (const id of ids) {
          await chooseOption(p.getByLabel("미리볼 게임"), id);
          await chooseOption(
            p.getByLabel("플레이 인원"),
            id === "hearts" ? "4" : id === "oldmaid" ? "3" : "2",
          );
          await button(p, "게임 시작").click();
          await expect(p.locator(scene[id])).toBeVisible();
          const playing = p.locator(
            id === "journey"
              ? ".journeyCityTable"
              : id === "world-trip"
                ? ".nightMarketTable"
                : ".play",
          );
          if (id === "world-trip")
            await expect(playing).toHaveAttribute("data-night-phase", "roll");
          else if (id !== "journey")
            await expect(playing).toHaveAttribute("data-game", id);
          const measure = async () => {
            const data = await plainContrast(p.locator(textControls));
            report.push(...data.map((x) => ({ id, ...x })));
          };
          await measure();
          await auditStep(p, id, measure);
          await measure();
          let box = await playing.evaluate((el) => [
            el.scrollWidth,
            el.clientWidth,
            document.documentElement.scrollWidth,
            innerWidth,
          ]);
          expect(box[0], id + " scene").toBeLessThanOrEqual(box[1] + 2);
          expect(box[2], id + " viewport").toBeLessThanOrEqual(box[3] + 1);
          await playing.screenshot({
            path: info.outputPath(width + "-" + id + ".png"),
          });
          if (id === "chess" || id === "yut" || id === "one") {
            await button(p, "전체 화면").click();
            await expect(p.locator(".roomStage")).toHaveAttribute(
              "data-fullscreen",
              width >= 700 ? "native" : "focus",
            );
            box = await p
              .locator(".roomStage")
              .evaluate((el) => [el.scrollWidth, el.clientWidth]);
            expect(box[0], id + " focus mode").toBeLessThanOrEqual(box[1] + 1);
            const exit = button(
              p,
              width >= 700 ? "전체 화면 종료" : "집중 모드 종료",
            );
            await expect(exit).toBeInViewport();
            await exit.click();
            await expect(p.locator(".roomStage")).toHaveAttribute(
              "data-fullscreen",
              "normal",
            );
          }
        }
        expect(errors).toEqual([]);
      } finally {
        const failures = report.filter((x) => x.ratio < 4.5);
        if (failures.length)
          console.log(width + "px contrast:", JSON.stringify(failures));
        await info.attach("plain-control-contrast", {
          body: JSON.stringify(report),
          contentType: "application/json",
        });
        await p.close();
      }
      expect(report.length).toBeGreaterThan(15);
      expect(
        report.filter((x) => x.id === "liar" && x.name.startsWith("개수"))
          .length,
      ).toBeGreaterThan(0);
      console.log(
        width + "px measured plain actions:",
        report.length,
        "minimum",
        Math.min(...report.map((x) => x.ratio)),
      );
      expect(report.filter((x) => x.ratio < 4.5)).toEqual([]);
    },
  );
}
