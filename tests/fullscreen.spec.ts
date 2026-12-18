import { memberName } from "./fixtures/nickname.ts";
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const stage = (page: Page) => page.locator(".roomStage");
const mode = (page: Page, value: "normal" | "native" | "focus") =>
  expect(stage(page)).toHaveAttribute("data-fullscreen", value);
const isNative = (page: Page) =>
  page.evaluate(
    () => document.fullscreenElement?.classList.contains("roomStage") ?? false,
  );

test("native fullscreen in a multiplayer game: rules, turns, browser exit and return to waiting", async ({
  browser,
  page: host,
}, info) => {
  const errors: string[] = [];
  host.on("pageerror", (error) => errors.push(error.message));
  const signup = await host.request.post("/api/register", {
    headers: { Origin: "http://127.0.0.1:4317" },
    data: {
      username: "fullscreen_host",
      password: "fullscreen host passphrase",
      inviteCode: process.env.HANPAN_TEST_INVITE,
    },
  });
  expect(signup.status()).toBe(201);
  await host.goto("/");
  await host
    .getByRole("button", { name: "요트 다이스 2–6인", exact: true })
    .click();
  await memberName(host, "강이");
  await host
    .getByRole("dialog")
    .getByRole("button", { name: "방 만들기", exact: true })
    .click();
  await expect(host.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
  await expect(button(host, "전체 화면")).toHaveCount(0);

  const guest = await browser.newPage();
  await guest.goto(host.url());
  await guest.getByLabel("닉네임").fill("바다");
  await button(guest, "입장하기").click();
  await button(host, "게임 시작").click();
  expect(await host.evaluate(() => document.fullscreenEnabled)).toBe(true);
  await button(host, "전체 화면").click();
  await mode(host, "native");
  expect(await isNative(host)).toBe(true);
  await mode(guest, "normal");
  await expect(host.getByRole("button", { name: "효과음 켜기" })).toBeVisible();
  await host.screenshot({ path: info.outputPath("fullscreen-desktop.png") });

  const rules = button(host, "게임 방법");
  await rules.click();
  await expect(stage(host).getByRole("dialog")).toBeVisible();
  await button(host, "게임 방법 닫기").click();
  await expect(rules).toBeFocused();
  expect(await isNative(host)).toBe(true);

  await button(host, "주사위 굴리기").click();
  await expect(guest.locator(".fieldTop")).toContainText("2회 남음");
  // Exercise the browser's exit independently of the UI click.
  await host.evaluate(() => document.exitFullscreen());
  await mode(host, "normal");
  await expect(button(host, "전체 화면")).toBeVisible();
  await button(host, "전체 화면").click();
  await mode(host, "native");
  await button(host, "전체 화면 종료").click();
  await mode(host, "normal");
  await expect.poll(() => isNative(host)).toBe(false);

  await button(host, "전체 화면").click();
  await mode(host, "native");
  await button(host, "현재 판 중단하기").click();
  await host
    .getByRole("alertdialog")
    .getByRole("button", { name: "판 끝내기", exact: true })
    .click();
  await expect(button(host, "게임 시작")).toBeVisible();
  await mode(host, "normal");
  await expect.poll(() => isNative(host)).toBe(false);
  expect(errors).toEqual([]);
  await guest.close();
});

test("unsupported mobile fullscreen uses accessible focus mode without interrupting the preview", async ({
  browser,
}, info) => {
  const phone = await browser.newPage({
    viewport: { width: 390, height: 670 },
    hasTouch: true,
    isMobile: true,
  });
  await phone.addInitScript(() => {
    Object.defineProperty(Element.prototype, "requestFullscreen", {
      configurable: true,
      value: undefined,
    });
  });
  await phone.goto("http://127.0.0.1:4318/debug");
  await expect(button(phone, "전체 화면")).toHaveCount(0);
  await button(phone, "게임 시작").tap();
  await button(phone, "전체 화면").tap();
  await mode(phone, "focus");
  await expect(
    phone.getByRole("heading", { name: "혼자 플레이 미리보기" }),
  ).toBeHidden();
  expect(await isNative(phone)).toBe(false);
  await expect(button(phone, "집중 모드 종료")).toBeInViewport();
  const sizes = await stage(phone).evaluate((node) => ({
    right: node.getBoundingClientRect().right,
    top: node.getBoundingClientRect().top,
    overflow: node.scrollWidth - node.clientWidth,
    viewport: window.visualViewport?.width ?? window.innerWidth,
  }));
  expect(sizes.top).toBe(0);
  expect(sizes.overflow).toBe(0);
  expect(sizes.right).toBeLessThanOrEqual(sizes.viewport + 1);
  const scorecard = await stage(phone)
    .locator(".sheet")
    .evaluate((sheet) => {
      const css = getComputedStyle(sheet);
      return [css.color, css.backgroundColor].map((value) =>
        (value.match(/\d+/g) ?? []).map(Number),
      );
    });
  const lightness = (color: number[]) =>
    color
      .slice(0, 3)
      .map((channel) => {
        const c = channel / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      })
      .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const [ink, background] = scorecard;
  expect(Math.max(...background.slice(0, 3))).toBeLessThan(95);
  expect(
    (lightness(ink) + 0.05) / (lightness(background) + 0.05),
  ).toBeGreaterThan(4.5);
  await phone.screenshot({
    path: info.outputPath("fullscreen-mobile-table.png"),
  });

  await button(phone, "주사위 굴리기").tap();
  await expect(phone.locator(".fieldTop")).toContainText("2회 남음");
  const revision = await stage(phone)
    .locator("main")
    .getAttribute("data-revision");
  const rules = button(phone, "게임 방법");
  await rules.tap();
  await expect(stage(phone).getByRole("dialog")).toBeVisible();
  await phone.keyboard.press("Escape");
  await expect(stage(phone).getByRole("dialog")).toHaveCount(0);
  await mode(phone, "focus");
  await expect(rules).toBeFocused();
  await expect(button(phone, "집중 모드 종료")).toBeInViewport();
  await phone.screenshot({ path: info.outputPath("fullscreen-mobile.png") });
  await phone.keyboard.press("Escape");
  await mode(phone, "normal");
  await expect(stage(phone).locator("main")).toHaveAttribute(
    "data-revision",
    revision!,
  );
  await expect(
    phone.getByRole("heading", { name: "혼자 플레이 미리보기" }),
  ).toBeVisible();

  await button(phone, "전체 화면").tap();
  await mode(phone, "focus");
  await button(phone, "집중 모드 종료").tap();
  await mode(phone, "normal");
  await phone.close();
});

test("a rejected fullscreen request falls back, but a supported preview uses native fullscreen", async ({
  page,
}) => {
  await page.goto("http://127.0.0.1:4318/debug");
  await button(page, "게임 시작").click();
  await button(page, "전체 화면").click();
  await mode(page, "native");
  await button(page, "전체 화면 종료").click();
  await mode(page, "normal");
  await page.evaluate(() => {
    Object.defineProperty(Element.prototype, "requestFullscreen", {
      configurable: true,
      value: () => Promise.reject(new DOMException("Embedded mode")),
    });
  });
  await button(page, "전체 화면").click();
  await mode(page, "focus");
  await expect(button(page, "주사위 굴리기")).toBeVisible();
  await button(page, "집중 모드 종료").click();
  await mode(page, "normal");
});
