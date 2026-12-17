import { expect, test } from "@playwright/test";
import { catalog, ids } from "../shared/games.ts";
import { books } from "../web/rulebook-content.ts";

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
]) {
  test(`all game rulebooks open and summarize without dropping detail at ${viewport.width}×${viewport.height}`, async ({
    page,
  }, info) => {
    test.setTimeout(145000);
    await page.setViewportSize(viewport);
    const chapters: string[] = [];
    page.on("request", (req) => {
      const path = new URL(req.url()).pathname;
      if (/\/assets\/rulebook-.*\.js$/.test(path)) chapters.push(path);
    });
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "게임 고르기" }),
    ).toBeVisible();
    expect(chapters).toEqual([]);
    for (const id of ids) {
      const name = catalog[id].name;
      const trigger = page.getByRole("button", {
        name: name + " 게임 방법",
        exact: true,
      });
      await trigger.click();
      const book = page.getByRole("dialog", { name, exact: true });
      await expect(book).toBeVisible();
      const memoHeight = await book
        .locator(".ruleQuickGrid")
        .evaluate((n) => n.getBoundingClientRect().height);
      expect(memoHeight).toBeLessThan(166);
      await expect(book.locator("[data-rule-memo=goal]")).toBeInViewport();
      await expect(book.locator("[data-rule-memo=steps] li")).toHaveCount(3);
      await expect(book.locator("[data-rule-memo=exception]")).toBeInViewport();
      const board = await book.evaluate((n) => {
        const e = n.getBoundingClientRect();
        const body = n.querySelector(".ruleBody")!;
        return {
          left: e.left,
          right: e.right,
          bottom: e.bottom,
          over: body.scrollWidth - body.clientWidth,
        };
      });
      expect(board.left).toBeGreaterThanOrEqual(0);
      expect(board.right).toBeLessThanOrEqual(viewport.width);
      expect(board.bottom).toBeLessThanOrEqual(viewport.height);
      expect(board.over).toBeLessThanOrEqual(1);
      const key: string = id;
      if (key === "world-trip") {
        await expect(book.locator(".nightGuide")).toContainText("440,000원");
        await expect(
          book.locator(".nightGuide [data-rule-section]"),
        ).toHaveCount(5);
        await book
          .getByRole("navigation", { name: "룰북 목차" })
          .getByRole("button", { name: "매입·건설", exact: true })
          .click();
        await expect(
          book.getByRole("heading", {
            name: "2. 토지를 먼저 사고, 나중에 다시 와서 지어요",
            exact: true,
          }),
        ).toBeFocused();
      } else {
        const reference = books[id];
        const rules = await book.locator(".ruleReference").evaluate((node) => ({
          objective: node.querySelector('[data-reference="objective"] > p')
            ?.textContent,
          setup: Array.from(
            node.querySelectorAll('[data-reference="setup"] li'),
          ).map((item) => item.textContent),
          turn: Array.from(
            node.querySelectorAll('[data-reference="turn"] li'),
          ).map((item) => item.textContent),
          actions: Array.from(
            node.querySelectorAll('[data-reference="actions"] li'),
          ).map((item) => item.textContent),
          scoring: Array.from(
            node.querySelectorAll('[data-reference="scoring"] li'),
          ).map((item) => item.textContent),
          example: node.querySelector('[data-reference="example"] > p')
            ?.textContent,
        }));
        expect(rules, name).toEqual(reference);
        const example = book
          .getByRole("navigation", { name: "룰북 목차" })
          .getByRole("button", { name: "예시", exact: true });
        await example.click();
        await expect(
          book.getByRole("heading", { name: "예시", exact: true }),
        ).toBeFocused();
      }
      const overview = book
        .getByRole("navigation", { name: "룰북 목차" })
        .getByRole("button", { name: "한눈에", exact: true });
      await overview.click();
      await expect(
        book.getByRole("heading", { name: "한눈에 보기", exact: true }),
      ).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(book).toHaveCount(0);
      await expect(trigger).toBeFocused();
    }
    expect(chapters.length).toBeGreaterThan(0);
    if (process.env.RULEBOOK_STILLS) {
      const title = viewport.width === 1280 ? "원카드" : "세계일주";
      await page
        .getByRole("button", { name: title + " 게임 방법", exact: true })
        .click();
      try {
        await page
          .getByRole("dialog", { name: title, exact: true })
          .screenshot({
            path: info.outputPath(
              (title === "원카드" ? "one-card" : "world-trip") +
                "-rulebook-" +
                viewport.width +
                ".png",
            ),
            timeout: 10000,
          });
      } catch (error) {
        console.warn("Optional rulebook still not obtained:", String(error));
      }
    }
  });
}

test("320px rulebook in a game detail keeps the full reference and cycles its keyboard focus", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 620 });
  await page.goto("/");
  const pick = page.getByRole("button", { name: "원카드 2–6인", exact: true });
  await pick.click();
  const detail = page.locator(".entryDialog");
  const trigger = detail.getByRole("button", {
    name: "게임 방법",
    exact: true,
  });
  await trigger.click();
  const book = page.locator(".ruleReader");
  const closeIcon = book.getByRole("button", { name: "게임 방법 닫기" });
  const closeFooter = book.getByRole("button", { name: "닫기", exact: true });
  await expect(closeIcon).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(closeFooter).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(closeIcon).toBeFocused();
  await book
    .getByRole("navigation", { name: "룰북 목차" })
    .getByRole("button", { name: "예시", exact: true })
    .click();
  const example = book.getByRole("heading", { name: "예시", exact: true });
  await expect(example).toBeFocused();
  await expect(example).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(detail).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(pick).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});
