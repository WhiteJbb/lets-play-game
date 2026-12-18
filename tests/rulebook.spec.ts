import { memberName } from "./fixtures/nickname.ts";
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { catalog, ids } from "../shared/games.ts";

const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });

test("every original game has its Korean rulebook in the lobby, loaded only on opening", async ({
  page,
}, info) => {
  const files: string[] = [];
  page.on("request", (r) => {
    if (/\/assets\/rulebook-.*\.js/.test(r.url())) files.push(r.url());
  });
  await page.goto("/");
  await expect(page.getByText("연결됨")).toBeVisible();
  expect(files).toEqual([]);
  for (const id of ids) {
    const title = catalog[id].name;
    const trigger = button(page, title + " 게임 방법");
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: title });
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "게임 방법 닫기" }),
    ).toBeFocused();
    await expect(dialog.getByText("이렇게 이겨요")).toBeVisible();
    const sections =
      id === "world-trip"
        ? [
            "1. 내 차례를 시작해요",
            "2. 토지를 먼저 사고, 나중에 다시 와서 지어요",
            "3. 전용기와 연결 노선",
            "4. 특별한 칸과 경매",
            "5. 지갑과 마지막 순위",
          ]
        : ["준비", "내 차례", "특수 행동과 제한", "승패와 동률", "예시"];
    for (const section of sections)
      await expect(
        dialog.getByRole("heading", { name: section, exact: true }),
      ).toHaveCount(1);
    if (id === "one")
      await dialog.screenshot({
        path: info.outputPath("desktop-rulebook.png"),
      });
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  }
  expect(files.length).toBeGreaterThan(0);
});

test("a mobile guest can read end-to-end while another player takes a turn", async ({
  page: a,
  browser,
}, info) => {
  const guest = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    const registration = await a.request.post("/api/register", {
      headers: { Origin: "http://127.0.0.1:4317" },
      data: {
        username: "rules_test",
        password: "synthetic rulebook test password",
        inviteCode: process.env.HANPAN_TEST_INVITE,
      },
    });
    expect(registration.status()).toBe(201);
    await a.goto("/");
    await a
      .getByRole("button", { name: "요트 다이스 2–6인", exact: true })
      .click();
    await memberName(a, "선");
    await a
      .getByRole("dialog")
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await expect(a.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
    await guest.goto(a.url());
    await guest.getByLabel("닉네임").fill("손님");
    await button(guest, "입장하기").click();
    await expect(guest.locator(".roomTitle")).toBeVisible();
    await button(a, "게임 시작").click();
    const trigger = button(guest, "게임 방법");
    await trigger.click();
    const dialog = guest.getByRole("dialog", { name: "요트 다이스" });
    await expect(dialog).toBeVisible();
    const body = dialog.getByRole("article", { name: "게임 규칙 본문" });
    expect(
      await body.evaluate((node) => node.scrollHeight > node.clientHeight),
    ).toBe(true);
    await body.evaluate((node) => {
      node.scrollTop = node.scrollHeight;
    });
    await expect(
      dialog.getByRole("heading", { name: "예시" }),
    ).toBeInViewport();
    await button(a, "주사위 굴리기").click();
    await expect(guest.locator(".fieldTop")).toContainText("2회 남음");
    await expect(
      dialog.getByText("읽는 동안에도 게임은 계속돼요."),
    ).toBeVisible();
    const rev = await guest.locator("main.room").getAttribute("data-revision");
    await guest.screenshot({ path: info.outputPath("mobile-rulebook.png") });
    await button(guest, "테이블로 돌아가기").click();
    await expect(trigger).toBeFocused();
    await expect(dialog).toHaveCount(0);
    await expect(guest.locator("main.room")).toHaveAttribute(
      "data-revision",
      rev!,
    );
    await expect(guest.locator(".fieldTop")).toContainText("선 님 차례");
  } finally {
    await guest.close();
  }
});
