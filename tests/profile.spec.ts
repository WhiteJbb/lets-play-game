import { memberName } from "./fixtures/nickname.ts";
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

test("mobile signup, a guest practice match without XP, logout and login", async ({
  browser,
  page: guest,
}, info) => {
  const user = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const username = "u_" + Date.now().toString(36);
  const password = "one local test passphrase";
  const errors: string[] = [];
  for (const p of [user, guest])
    p.on("pageerror", (e) => errors.push(e.message));
  const profile = user.getByRole("dialog");
  try {
    await user.goto("/");
    await expect(button(user, "방 만들기")).toHaveCount(0);
    await button(user, "로그인").click();
    await button(user, "회원가입").click();
    await profile.getByLabel("아이디").fill(username);
    await profile.getByLabel("비밀번호").fill(password);
    await profile.getByLabel("가입 초대 코드").fill("wrong_code".repeat(4));
    await button(user, "가입하기").click();
    await expect(profile.getByRole("alert")).toContainText(
      "가입 초대 코드가 맞지 않아요.",
    );
    await profile
      .getByLabel("가입 초대 코드")
      .fill(process.env.HANPAN_TEST_INVITE!);
    await button(user, "가입하기").click();
    await expect(
      profile.getByRole("heading", { name: "내 전적" }),
    ).toBeVisible();
    await expect(profile.getByText(/누적 0 XP/)).toBeVisible();
    expect(
      await user.evaluate(() => document.cookie.includes("hanpan.sid")),
    ).toBe(false);
    await button(user, "계정 창 닫기").click();

    await user.getByRole("button", { name: "오목 2인" }).click();
    await memberName(user, "민트");
    await user
      .getByRole("dialog")
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await expect(user.locator(".roomTitle")).toBeVisible();
    await guest.goto(user.url());
    await guest.getByLabel("닉네임").fill("망고");
    await button(guest, "입장하기").click();
    await expect(guest.locator(".roomTitle")).toBeVisible();
    await user.reload();
    await expect(user.locator(".roomTitle")).toBeVisible();

    // With only one signed-in player, the returning host keeps the controls.
    await expect(button(guest, "게임 시작")).toHaveCount(0);
    await button(user, "게임 시작").click();
    await expect(user.locator(".grid button")).toHaveCount(225);
    for (const [a, b] of [
      [1, 1],
      [2, 2],
      [3, 4],
      [4, 5],
    ]) {
      await button(user, `${a}열 1행`).click();
      await button(guest, `${b}열 3행`).click();
    }
    await button(user, "5열 1행").click();
    await expect(user.locator(".winner")).toContainText("민트 승리");
    await expect(
      user.getByRole("heading", { name: "민트 승리" }),
    ).toBeVisible();
    await expect(user.locator(".finishPersonal")).toHaveText("내 결과: 승리");
    await expect(
      guest.getByRole("heading", { name: "민트 승리" }),
    ).toBeVisible();
    await expect(guest.locator(".finishPersonal")).toHaveText("내 결과: 패배");
    await expect(button(guest, "다시 하기")).toHaveCount(0);
    await expect(user.locator(".finishTally li")).toHaveCount(2);
    await button(user, "마지막 판 보기").click();
    await expect(user.locator(".felt")).toBeFocused();
    await expect(user.locator(".grid [data-hit=true]").first()).toBeVisible();
    await button(user, "결과 자세히 보기").click();
    await expect(button(user, "결과 닫기")).toBeFocused();
    await expect(user.locator(".rankFinishReceipt")).toHaveCount(0);
    await expect(user.locator(".rankPending")).toContainText(
      "랭크와 계정 보상에는 반영되지 않아요.",
    );
    await expect(guest.locator(".matchRecord")).toHaveCount(0);
    await expect(guest.getByText("@" + username)).toHaveCount(0);

    await button(user, "결과 닫기").click();
    await button(user, "내 전적").click();
    await expect(profile.getByText(/누적 0 XP/)).toBeVisible();
    await expect(profile.getByText("아직 경기 없음")).toBeVisible();
    await expect(profile.locator(".rankLegacy")).toHaveCount(0);
    await expect(button(user, "로그아웃")).toBeDisabled();
    expect(
      await user.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await user.screenshot({ path: info.outputPath("profile-mobile.png") });
    await button(user, "계정 창 닫기").click();
    await button(user, "나가기").click();
    await button(user, "내 전적").click();
    await button(user, "로그아웃").click();
    await expect(
      profile.getByRole("heading", { name: "TABLE NO. 5 계정" }),
    ).toBeVisible();
    await profile.getByLabel("아이디").fill(username);
    await profile.getByLabel("비밀번호").fill(password);
    await button(user, "로그인하기").click();
    await expect(profile.getByText(/누적 0 XP/)).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await user.close();
  }
});
