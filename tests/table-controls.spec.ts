import { expect, test, type Page } from "@playwright/test";
import { chooseOption } from "./table-select-driver.ts";
test.use({
  viewport: { width: 1440, height: 900 },
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--disable-gpu", "--disable-webgl"],
    ignoreDefaultArgs: ["--enable-unsafe-swiftshader", "--hide-scrollbars"],
  },
});
const origin = process.env.CONTROL_ORIGIN ?? "http://127.0.0.1:4317";
const preview = process.env.CONTROL_PREVIEW ?? "http://127.0.0.1:4318";
async function bounds(page: Page) {
  const menu = page.getByRole("listbox");
  await expect(menu).toBeVisible();
  const rect = (await menu.boundingBox())!;
  const size = page.viewportSize()!;
  expect(rect.x).toBeGreaterThanOrEqual(0);
  expect(rect.y).toBeGreaterThanOrEqual(0);
  expect(rect.x + rect.width).toBeLessThanOrEqual(size.width + 1);
  expect(rect.y + rect.height).toBeLessThanOrEqual(size.height + 1);
  await expect(menu).toHaveCSS("background-color", "rgb(32, 45, 37)");
}
test("actual preview dropdown, keyboard/cancel/tab, bid action, fullscreen and narrow viewport", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(preview + "/debug");
  const games = page.getByRole("combobox", { name: "미리볼 게임" });
  await games.click();
  await bounds(page);
  await page.screenshot({ path: info.outputPath("game-menu-desktop.png") });
  const prior = await games.textContent();
  await games.press("End");
  await games.press("Escape");
  await expect(games).toBeFocused();
  await expect(games).toHaveText(prior!);
  await games.press("Enter");
  await games.press("Tab");
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(
    page.getByRole("combobox", { name: "플레이 인원" }),
  ).toBeFocused();
  await chooseOption(games, "liar");
  await page.getByLabel("다른 좌석 자동 진행").uncheck();
  await page.getByRole("button", { name: "게임 시작", exact: true }).click();
  const quantity = page.getByRole("combobox", { name: "개수", exact: true });
  await quantity.focus();
  await quantity.press("Enter");
  await quantity.press("Home");
  await quantity.press("ArrowDown");
  await quantity.press("Enter");
  await expect(quantity).toHaveText("2");
  await quantity.press("Enter");
  await quantity.press("3");
  await quantity.press("Enter");
  await expect(quantity).toHaveText("3");
  const face = page.getByRole("combobox", { name: "눈", exact: true });
  await chooseOption(face, "bid:3:4");
  // Re-selecting the current choice must not reset the bid or live preview.
  await chooseOption(quantity, "3");
  await expect(face).toHaveText("4");
  await chooseOption(games, "liar");
  await chooseOption(page.getByRole("combobox", { name: "플레이 인원" }), "2");
  await expect(face).toHaveText("4");
  await face.click();
  await bounds(page);
  await page.screenshot({ path: info.outputPath("bid-menu-desktop.png") });
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "전체 화면", exact: true }).click();
  await expect(page.locator(".roomStage")).toHaveAttribute(
    "data-fullscreen",
    "native",
  );
  await face.click();
  await bounds(page);
  expect(
    await page
      .getByRole("listbox")
      .evaluate((node) => document.fullscreenElement?.contains(node)),
  ).toBe(true);
  await page.screenshot({ path: info.outputPath("bid-menu-fullscreen.png") });
  await page.keyboard.press("Escape");
  await expect(page.locator(".roomStage")).toHaveAttribute(
    "data-fullscreen",
    "native",
  );
  await page.getByRole("button", { name: "선언", exact: true }).click();
  await expect(page.locator(".bid")).toHaveCount(0);
  await page
    .getByRole("button", { name: "전체 화면 종료", exact: true })
    .click();
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await games.click();
    await bounds(page);
    await page.screenshot({ path: info.outputPath(`menu-${width}.png`) });
    await page.keyboard.press("Escape");
  }
  expect(errors).toEqual([]);
});
test("real account native modal menu, filters, checkbox and fallback without popover API", async ({
  page,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const response = await page.request.post(origin + "/api/register", {
    headers: { Origin: origin },
    data: {
      username: "controls_" + Date.now().toString(36),
      password: "local-controls-test-password",
      inviteCode: process.env.HANPAN_TEST_INVITE,
    },
  });
  expect(response.ok()).toBe(true);
  await page.goto(origin);
  await page.getByRole("button", { name: "내 전적", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "내 전적", exact: true });
  const games = dialog.getByRole("combobox", { name: "게임", exact: true });
  await games.click();
  await bounds(page);
  expect(
    await page
      .getByRole("listbox")
      .evaluate((node) => node.closest("dialog")?.open),
  ).toBe(true);
  await page.screenshot({ path: info.outputPath("profile-menu-desktop.png") });
  await games.press("End");
  await games.press("Escape");
  await expect(dialog).toBeVisible();
  await expect(games).toBeFocused();
  await chooseOption(games, "yut");
  await chooseOption(
    dialog.getByRole("combobox", { name: "부문", exact: true }),
    "team",
  );
  await expect(
    dialog.getByRole("combobox", { name: "부문", exact: true }),
  ).toContainText("팀전");
  await chooseOption(dialog.getByRole("combobox", { name: "시즌", exact: true }), "");
  await chooseOption(dialog.getByRole("combobox", { name: "모드", exact: true }), "ranked");
  await chooseOption(dialog.getByRole("combobox", { name: "인원", exact: true }), "4");
  await dialog.getByRole("tab", { name: "칭호와 업적" }).click();
  await chooseOption(dialog.getByRole("combobox", { name: "대표 칭호", exact: true }), "");
  await expect(dialog.getByRole("combobox", { name: "대표 칭호", exact: true })).toContainText("장착 안 함");
  const check = dialog.getByLabel("친구에게 개인 기록 공개");
  await dialog.evaluate(node => { node.scrollTop = node.scrollHeight; });
  await expect(dialog.getByRole("button", { name: "계정 창 닫기" })).toBeInViewport();
  await page.screenshot({ path: info.outputPath("profile-sticky-controls.png") });
  await check.click();
  await expect(check).not.toBeChecked();
  await expect(check).toHaveCSS("appearance", "none");
  await expect(dialog.getByText("설정을 저장했어요.")).toBeVisible();
  await dialog.getByRole("tab", { name: "게임별 기록", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await games.click();
  await bounds(page);
  await page.screenshot({ path: info.outputPath("profile-menu-390.png") });
  await page.keyboard.press("Escape");
  await page.addInitScript(() => {
    Object.defineProperty(HTMLElement.prototype, "showPopover", {
      value: undefined,
      configurable: true,
    });
  });
  await page.reload();
  await page.getByRole("button", { name: "내 전적", exact: true }).click();
  await games.click();
  await bounds(page);
  expect(await page.getByRole("listbox").getAttribute("popover")).toBe(null);
  await page.getByRole("option", { name: "원카드", exact: true }).click();
  await expect(games).toContainText("원카드");
  expect(errors).toEqual([]);
});

test("zero-score confirmation uses the tabletop modal and restores the exact score cell", async ({
  page,
}, info) => {
  await page.goto(preview + "/debug");
  await page.getByLabel("다른 좌석 자동 진행").uncheck();
  await page.getByRole("button", { name: "게임 시작", exact: true }).click();
  await page
    .getByRole("button", { name: "주사위 굴리기", exact: true })
    .click();
  const openScore = page.getByRole("button", {
    name: "점수 기록",
    exact: true,
  });
  if (await openScore.isVisible()) await openScore.click();
  const zero = page.locator(".yachtScorebook button[data-zero=true]").first();
  await expect(zero).toBeEnabled();
  const name = await zero.getAttribute("aria-label");
  await zero.click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toBeVisible();
  await expect(
    confirm.getByRole("button", { name: "다른 항목 보기" }),
  ).toBeFocused();
  await page.screenshot({
    path: info.outputPath("yacht-zero-confirmation.png"),
  });
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: name!, exact: true }),
  ).toBeFocused();
  await zero.click();
  await confirm.getByRole("button", { name: "0점 기록", exact: true }).click();
  await expect(confirm).toHaveCount(0);
  await expect(
    page.locator(".yachtScorebook td[data-you=true] .scoreCommitted"),
  ).toHaveCount(1);
});

test("touch choices remain selectable in a narrow popup", async ({ browser }, info) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    await page.goto(preview + "/debug");
    const games = page.getByRole("combobox", { name: "미리볼 게임" });
    await games.tap();
    await bounds(page);
    await page.getByRole("option", { name: "원카드", exact: true }).tap();
    await expect(games).toContainText("원카드");
    const seats = page.getByRole("combobox", { name: "플레이 인원" });
    await seats.tap();
    await bounds(page);
    await page.screenshot({ path: info.outputPath("touch-player-menu-390.png") });
    await page.getByRole("option", { name: "3명", exact: true }).tap();
    await expect(seats).toHaveText("3명");
  } finally { await page.close(); }
});
