import { chooseOption } from "./table-select-driver.ts";
import { expect, test } from "@playwright/test";

test.use({
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--disable-webgl"],
  },
});
test("Journey's keyboard-accessible sign legend explains tile timing at desktop sizes", async ({
  page,
}, info) => {
  await page.goto(
    new URL(
      "/debug",
      process.env.JOURNEY_LEGEND_ORIGIN ?? "http://127.0.0.1:4318",
    ).toString(),
  );
  await chooseOption(
    page.getByRole("combobox", { name: "미리볼 게임" }),
    "journey",
  );
  await page.getByRole("button", { name: "게임 시작", exact: true }).click();
  const map = page.locator(".journeyCity[data-renderer='fallback']");
  await expect(map).toBeVisible();
  const viewMap = page.getByRole("button", { name: "지도 보기", exact: true });
  await viewMap.click();
  const legend = map.getByRole("complementary", { name: "도로 칸 안내" });
  const toggle = legend.getByRole("button", { name: "도로 칸 범례" });
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(legend).toContainText("완료 사건은 은퇴 때 한 장당 50만 원");
  await expect(page.locator(".journeyRetirementPouch")).toContainText(
    "은퇴 적립",
  );
  for (const name of [
    "통과해도 발동",
    "멈춤 때만",
    "반드시 정차",
    "첫 진로 선택",
  ])
    await expect(
      legend.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
  for (const label of [
    "급여",
    "사건 카드",
    "배우자",
    "아이",
    "쌍둥이",
    "주택 선택",
    "은퇴·도착",
  ])
    await expect(legend.getByText(label, { exact: true })).toBeVisible();
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({
      width,
      height: width === 1280 ? 720 : width === 1440 ? 900 : 1080,
    });
    const bound = await legend.boundingBox();
    const viewport = page.viewportSize()!;
    expect(
      bound && bound.x >= 0 && bound.x + bound.width <= viewport.width,
    ).toBe(true);
    await page.getByRole("button", { name: "선택 창 다시 열기" }).click();
    const route = page.locator('[data-journey-choice="journeyPath:A"]');
    await expect(route).toBeEnabled();
    await route.click({ trial: true });
    await viewMap.click();
  }
  if (process.env.JOURNEY_LEGEND_CAPTURE)
    await map.screenshot({ path: info.outputPath("journey-tile-legend.png") });
  await toggle.focus();
  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(
    legend.getByRole("heading", { name: "반드시 정차" }),
  ).toHaveCount(0);
});
