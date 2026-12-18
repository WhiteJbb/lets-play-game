import { chooseOption } from "./table-select-driver.ts";
import { expect, test, type Locator, type Page } from "@playwright/test";

const start = async (page: Page) => {
  await page.goto("http://127.0.0.1:4318/debug");
  await page.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
  await chooseOption(page.getByLabel("미리볼 게임"), "yut");
  await chooseOption(page.getByLabel("플레이 인원"), { label: "4명" });
  await page.getByRole("button", { name: "게임 시작", exact: true }).click();
  await expect(
    page.getByRole("group", { name: "윷판", exact: true }),
  ).toBeVisible();
};
const box = async (target: Locator) => {
  await expect(target).toBeVisible();
  return (await target.boundingBox())!;
};

test("native fullscreen enlarges Yut’s real throw stage, sticks and input target without distorting the course", async ({
  browser,
}, info) => {
  test.setTimeout(90000);
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    reducedMotion: "reduce",
  });
  try {
    await start(page);
    const tray = page.locator(".yutThrow");
    const stick = tray.locator(".yutThrowStill > i").first();
    const board = page.getByRole("group", { name: "윷판", exact: true });
    const gate = page.locator("[data-yut-finish]");
    const roll = page.getByRole("button", { name: "윷 던지기", exact: true });
    const identities = async () =>
      page.locator(".roomStage .play[data-game=yut]").evaluate((play) => {
        const visible = (el: Element) => el.getBoundingClientRect().width > 0;
        const names = [
          ...play.querySelectorAll(
            ".playSeatIdentity > strong, .selfTag > strong, .playerSignature > strong",
          ),
        ].filter(visible);
        const avatars = [
          ...play.querySelectorAll("[data-play-seat-avatar]"),
        ].filter(visible);
        return {
          font: names.map((el) =>
            Number.parseFloat(getComputedStyle(el).fontSize),
          ),
          tokens: avatars.map((el) => el.getBoundingClientRect().width),
          labelsFit: names.every((el) => {
            const box = el.getBoundingClientRect();
            return (
              box.left >= 0 &&
              box.right <= innerWidth &&
              box.top >= 0 &&
              box.bottom <= innerHeight
            );
          }),
        };
      });
    const before = {
      people: await identities(),
      tray: await box(tray),
      stick: await box(stick),
      roll: await box(roll),
    };
    for (const [width, height] of [
      [1280, 720],
      [1440, 900],
      [1920, 1080],
      [2560, 1080],
    ]) {
      await page.setViewportSize({ width, height });
      await page
        .getByRole("button", { name: "전체 화면", exact: true })
        .click();
      await expect(page.locator(".roomStage")).toHaveAttribute(
        "data-fullscreen",
        "native",
      );
      await expect(tray).toBeInViewport({ ratio: 0.99 });
      await expect(gate).toBeInViewport({ ratio: 0.99 });
      const now = {
        tray: await box(tray),
        stick: await box(stick),
        roll: await box(roll),
        board: await box(board),
      };
      expect(now.tray.width).toBeGreaterThanOrEqual(width >= 1920 ? 420 : 295);
      expect(now.tray.width).toBeGreaterThan(before.tray.width * 1.45);
      expect(now.stick.height).toBeGreaterThan(before.stick.height * 1.4);
      expect(now.roll.width).toBeGreaterThan(before.roll.width * 1.4);
      expect(now.roll.width).toBeGreaterThan(now.tray.width * 0.9);
      expect(now.roll.height).toBeGreaterThanOrEqual(54);
      expect(Math.abs(now.board.width - now.board.height)).toBeLessThan(2);
      expect(now.board.x + now.board.width).toBeLessThan(now.tray.x);
      expect(now.board.y + now.board.height).toBeLessThanOrEqual(height);
      await expect(roll).toBeInViewport({ ratio: 0.99 });
      const people = await identities();
      expect(people.font).toHaveLength(4);
      expect(people.tokens).toHaveLength(4);
      expect(people.labelsFit).toBe(true);
      expect(Math.min(...people.font)).toBeGreaterThanOrEqual(
        Math.min(...before.people.font),
      );
      expect(Math.min(...people.tokens)).toBeGreaterThanOrEqual(
        Math.min(...before.people.tokens),
      );
      expect(Math.max(...people.font) - Math.min(...people.font)).toBeLessThan(
        0.1,
      );
      console.log("Combined Yut fit", {
        width,
        height,
        font: people.font[0],
        avatar: people.tokens[0],
        tray: now.tray.width,
        stick: now.stick.height,
        roll: now.roll.width,
      });
      if (width === 1440 && process.env.YUT_PLAY_COMBINED_CAPTURE)
        await page.screenshot({
          path: info.outputPath("combined-yut-1440.png"),
        });
      await page
        .getByRole("button", { name: "전체 화면 종료", exact: true })
        .click();
    }
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.getByRole("button", { name: "전체 화면", exact: true }).click();
    const turn = page.locator(".roomStage main");
    const revision = await turn.getAttribute("data-revision");
    const fallback = page.getByRole("button", { name: "동작 없이 던지기" });
    for (const target of [roll, fallback]) {
      await target.focus();
      await expect(target).toBeFocused();
      await target.press("Enter");
      await target.press("Space");
      await expect(turn).toHaveAttribute("data-revision", revision!);
    }
    await expect(page.getByText(/Enter 또는 Space/)).toHaveCount(0);
    const bounds = await box(roll);
    const center = {
      x: bounds.x + bounds.width * 0.45,
      y: bounds.y + bounds.height * 0.65,
    };
    await page.mouse.click(center.x, center.y);
    await expect(turn).toHaveAttribute("data-revision", revision!);
    await page.mouse.move(center.x, center.y);
    await page.mouse.down();
    await page.mouse.move(center.x + 40, center.y + 10, { steps: 6 });
    await page.mouse.up();
    await expect(turn).toHaveAttribute("data-revision", revision!);
    await page.mouse.move(center.x, center.y);
    await page.mouse.down();
    await page.mouse.move(center.x, center.y - 90, { steps: 6 });
    await expect(tray).toHaveAttribute("data-grab", "armed");
    await page.keyboard.press("Escape");
    await expect(tray).not.toHaveAttribute("data-grab", "armed");
    await page.mouse.up();
    await expect(turn).toHaveAttribute("data-revision", revision!);
    await page.mouse.move(center.x, center.y);
    await page.mouse.down();
    await page.mouse.move(center.x + 12, center.y - 95, { steps: 9 });
    await expect(tray).toHaveAttribute("data-grab", "armed");
    await expect(turn).toHaveAttribute("data-revision", revision!);
    if (process.env.YUT_PLAY_COMBINED_CAPTURE)
      await page.screenshot({
        path: info.outputPath("yut-swipe-armed-1280.png"),
      });
    await page.mouse.up();
    await expect(turn).not.toHaveAttribute("data-revision", revision!);
    expect(Number(await turn.getAttribute("data-revision"))).toBe(
      Number(revision) + 1,
    );
    await expect(tray.locator(".yutThrowStill > i")).toHaveCount(4);
    await expect(tray).toBeInViewport({ ratio: 0.99 });
  } finally {
    await page.close();
  }
});
