import { chooseOption } from "./table-select-driver.ts";
import { expect, test } from "@playwright/test";
const origin = process.env.POSTGAME_SOLO_ORIGIN ?? "http://127.0.0.1:4318";
test.use({
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--disable-gpu", "--disable-webgl"],
  },
});
const phase = process.env.MODAL_CAPTURE ?? "after";
test("PC normal and native fullscreen overlay visual evidence", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(origin + "/debug");
  await page.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
  await chooseOption(page.getByLabel("미리볼 게임"), "one");
  await page.getByRole("button", { name: "게임 시작", exact: true }).click();
  await page.getByRole("button", { name: "게임 방법", exact: true }).click();
  await expect(page.locator("dialog.ruleReader")).toBeVisible();
  await page.screenshot({ path: info.outputPath(phase + "-rules-1440.png") });
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "게임 방법", exact: true }),
  ).toBeFocused();
  await page
    .getByRole("button", { name: "결과까지 진행", exact: true })
    .click();
  await expect(page.locator("dialog.outcomeDialog")).toBeVisible();
  await page.screenshot({ path: info.outputPath(phase + "-result-1440.png") });
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.getByRole("button", { name: "전체 화면", exact: true }).click();
  await expect(page.locator(".roomStage")).toHaveAttribute(
    "data-fullscreen",
    "native",
  );
  await page
    .getByRole("button", { name: "결과 자세히 보기", exact: true })
    .click();
  await page.screenshot({
    path: info.outputPath(phase + "-result-fullscreen-1920.png"),
  });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "게임 방법", exact: true }).click();
  await page.screenshot({
    path: info.outputPath(phase + "-rules-fullscreen-1920.png"),
  });
});

for (const [width, height] of [
  [1280, 720],
  [390, 844],
  [320, 640],
]) {
  test(`rulebook reading and confirmation stay reachable at ${width}`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height });
    await page.goto(origin + "/debug");
    await page.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
    await chooseOption(page.getByLabel("미리볼 게임"), "one");
    await page.getByRole("button", { name: "게임 시작", exact: true }).click();
    const rules = page.getByRole("button", { name: "게임 방법", exact: true });
    await rules.click();
    const dialog = page.locator("dialog.ruleReader");
    await expect(dialog).toBeVisible();
    const metrics = await dialog.evaluate((n) => ({
      width: n.getBoundingClientRect().width,
      height: n.getBoundingClientRect().height,
      overflow: n.scrollWidth - n.clientWidth,
    }));
    expect(metrics.width).toBeLessThanOrEqual(width);
    expect(metrics.height).toBeLessThanOrEqual(height);
    expect(metrics.overflow).toBeLessThanOrEqual(1);
    await dialog.getByRole("button", { name: "예시", exact: true }).click();
    await expect(dialog.locator('[data-rule-section="example"]')).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(rules).toBeFocused();
    const leave = page.getByRole("button", { name: "나가기", exact: true });
    await leave.click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toContainText("모두의 현재 판이 종료");
    await expect(
      confirm.getByRole("button", { name: "계속 플레이", exact: true }),
    ).toBeFocused();
    await page.screenshot({
      path: info.outputPath("confirm-" + width + ".png"),
    });
    await page.keyboard.press("Escape");
    await expect(confirm).toHaveCount(0);
    await expect(leave).toBeFocused();
    await expect(page.locator(".roomStage")).toHaveAttribute(
      "data-phase",
      "playing",
    );
  });
}

test("confirmation accepts only the explicit action and contains keyboard focus", async ({
  page,
}) => {
  await page.goto(origin + "/debug");
  await page.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
  await chooseOption(page.getByLabel("미리볼 게임"), "one");
  await page.getByRole("button", { name: "게임 시작", exact: true }).click();
  await page.getByRole("button", { name: "나가기", exact: true }).click();
  const dlg = page.getByRole("alertdialog");
  const safe = dlg.getByRole("button", { name: "계속 플레이", exact: true });
  const commit = dlg.getByRole("button", { name: "나가기", exact: true });
  await expect(safe).toBeFocused();
  await commit.focus();
  await page.keyboard.press("Tab");
  await expect(dlg.getByRole("button", { name: "확인 창 닫기" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(commit).toBeFocused();
  await commit.click();
  await expect(dlg).toHaveCount(0);
  await expect(page.locator(".roomStage")).toHaveAttribute(
    "data-phase",
    "waiting",
  );
});
