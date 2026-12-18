import { expect, test, type Locator, type Page } from "@playwright/test";
import { chooseOption } from "./table-select-driver.ts";

const preview = process.env.DICE_PREVIEW_URL ?? "http://127.0.0.1:4318/debug";
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const sizes = [
  [1152, 768, false],
  [1280, 720, false],
  [1440, 900, false],
  [1744, 1350, true],
  [1920, 1080, true],
  [2560, 1080, true],
] as const;

async function start(p: Page, game: string, full: boolean) {
  await p.goto(preview);
  await p.getByLabel("다른 좌석 자동 진행").uncheck();
  await chooseOption(
    p.getByRole("combobox", { name: "미리볼 게임", exact: true }),
    game,
  );
  await chooseOption(
    p.getByRole("combobox", { name: "플레이 인원", exact: true }),
    "6",
  );
  await button(p, "게임 시작").click();
  if (full) {
    await button(p, "전체 화면").click();
    await expect(p.locator(".roomStage")).toHaveAttribute(
      "data-fullscreen",
      "native",
    );
  } else {
    // Align the debug room with the viewport; preview tooling is not game UI.
    await p
      .locator(".roomStage")
      .evaluate((n) => n.scrollIntoView({ block: "start" }));
  }
}
async function usable(control: Locator) {
  await expect(control).toBeInViewport({ ratio: 1 });
  expect(
    await control.evaluate((n) => {
      const r = n.getBoundingClientRect();
      return (
        n.scrollWidth <= n.clientWidth + 1 &&
        [
          [0.1, 0.5],
          [0.5, 0.5],
          [0.9, 0.5],
        ].every(([x, y]) =>
          n.contains(
            document.elementFromPoint(r.x + r.width * x, r.y + r.height * y),
          ),
        )
      );
    }),
    (await control.getAttribute("aria-label")) ?? (await control.innerText()),
  ).toBe(true);
}
async function nextSeat(p: Page, full: boolean, name: RegExp) {
  if (full) await button(p, "전체 화면 종료").click();
  await p
    .getByRole("group", { name: "조작할 좌석" })
    .getByRole("button", { name })
    .click();
  if (full) await button(p, "전체 화면").click();
  else
    await p
      .locator(".roomStage")
      .evaluate((n) => n.scrollIntoView({ block: "start" }));
}

for (const [width, height, full] of sizes) {
  test(`six-seat Yacht real controls and score cells ${width}x${height} ${full ? "native" : "window"}`, async ({
    browser,
  }, info) => {
    const p = await browser.newPage({
      viewport: { width, height },
      screen: { width, height },
      reducedMotion: "reduce",
    });
    try {
      await start(p, "yacht", full);
      const roll = button(p, "주사위 굴리기");
      await usable(roll);
      await roll.click();
      const dice = p.locator(".yachtDieControl");
      for (const die of await dice.all()) await usable(die);
      await dice.nth(0).click();
      await expect(dice.nth(0)).toHaveAttribute("aria-pressed", "true");
      const value = await dice
        .nth(0)
        .locator("[data-result-face]")
        .getAttribute("data-result-face");
      await usable(button(p, "다시 굴리기"));
      await button(p, "다시 굴리기").click();
      await expect(dice.nth(0).locator("[data-result-face]")).toHaveAttribute(
        "data-result-face",
        value!,
      );
      const book = p.locator(".yachtScorebook");
      // Check cell containment, not only the outer scorebook rectangle. A six-seat
      // fixed table can look in-bounds while its 38px buttons spill into neighbours.
      expect(
        await book
          .locator("[data-score-state=candidate] button")
          .evaluateAll((bs) =>
            bs.every((b) => {
              const a = b.getBoundingClientRect(),
                c = b.closest("td")!.getBoundingClientRect();
              return (
                a.left >= c.left &&
                a.right <= c.right &&
                b.scrollWidth <= b.clientWidth + 1
              );
            }),
          ),
      ).toBe(true);
      await p.screenshot({ path: info.outputPath("before-score.png") });
      expect(
        await book.locator("[data-score-row] th").evaluateAll((cells) =>
          cells.every((n) => {
            const r = document.createRange();
            r.selectNodeContents(n);
            return (
              r.getBoundingClientRect().right <=
              n.getBoundingClientRect().right - 2
            );
          }),
        ),
      ).toBe(true);
      const zero = book.locator("button[data-zero=true]").last();
      await zero.scrollIntoViewIfNeeded();
      await usable(zero);
      await zero.click();
      const dialog = p.getByRole("alertdialog");
      await expect(dialog).toBeVisible();
      for (const b of await dialog.getByRole("button").all()) await usable(b);
      await p.screenshot({ path: info.outputPath("zero-confirm.png") });
      await dialog
        .getByRole("button", { name: "확인 창 닫기", exact: true })
        .click();
      await expect(zero).toBeFocused();
      await zero.click();
      await dialog.locator(".confirmCommit").click();
      await expect(p.locator(".fieldTop")).toContainText("망고");
      await p.screenshot({ path: info.outputPath("scored.png") });
      expect(
        await book
          .locator("th")
          .first()
          .evaluate((n) => parseFloat(getComputedStyle(n).fontSize)),
      ).toBeLessThanOrEqual(18);
    } finally {
      await p.close();
    }
  });
  test(`six-seat Liar bid menu and full reveal ${width}x${height} ${full ? "native" : "window"}`, async ({
    browser,
  }, info) => {
    const p = await browser.newPage({
      viewport: { width, height },
      screen: { width, height },
      reducedMotion: "reduce",
    });
    try {
      await start(p, "liar", full);
      for (const b of await p.locator(".bid button").all()) await usable(b);
      await p.getByRole("combobox", { name: "개수", exact: true }).click();
      const menu = p.getByRole("listbox");
      await expect(menu).toBeInViewport({ ratio: 1 });
      await p.keyboard.press("End");
      await p.keyboard.press("Enter");
      await expect(
        p.getByRole("combobox", { name: "개수", exact: true }),
      ).toContainText("30");
      await chooseOption(
        p.getByRole("combobox", { name: "눈", exact: true }),
        "bid:30:6",
      );
      await button(p, "선언").click();
      await expect(p.locator(".bidSpoken")).toContainText("30개 이상");
      await nextSeat(p, full, /망고/);
      await usable(button(p, "도전!"));
      await button(p, "도전!").click();
      await expect(p.locator(".liarEvidenceRow")).toHaveCount(6);
      await nextSeat(p, full, /민트/);
      await usable(button(p, "다음 굴림"));
      const rows = await p.locator(".liarEvidenceRow").all();
      for (const row of rows) await expect(row).toBeInViewport({ ratio: 1 });
      await p.screenshot({ path: info.outputPath("reveal.png") });
      await button(p, "다음 굴림").click();
      await expect(p.locator(".liarScene")).toHaveAttribute(
        "data-reveal",
        "false",
      );
    } finally {
      await p.close();
    }
  });
}
