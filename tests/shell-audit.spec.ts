import { expect, test } from "@playwright/test";

test("320px modal hierarchy, rulebook jumps, inline auth errors and focus return", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 620 });
  await page.goto("/");
  const one = page.getByRole("button", { name: "원카드 2–6인", exact: true });
  await one.click();
  const detail = page.locator(".entryDialog");
  await expect(detail).toBeVisible();
  await expect(detail).toHaveCSS("background-color", "rgb(36, 44, 40)");
  await expect(
    detail.getByRole("button", { name: "로그인하고 방 만들기" }),
  ).toHaveCSS("color", "rgb(32, 42, 35)");
  await page.screenshot({ path: info.outputPath("one-card-320.png") });
  const rules = detail.getByRole("button", { name: "게임 방법", exact: true });
  await rules.click();
  const book = page.locator(".ruleReader");
  await expect(book).toBeVisible();
  await book
    .getByRole("navigation", { name: "룰북 목차" })
    .getByRole("button", { name: "예시", exact: true })
    .click();
  await expect(
    book.getByRole("heading", { name: "예시", exact: true }),
  ).toBeFocused();
  await expect(
    book.getByRole("heading", { name: "예시", exact: true }),
  ).toBeInViewport();
  await page.screenshot({ path: info.outputPath("rulebook-example-320.png") });
  await page.keyboard.press("Escape");
  await expect(rules).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(one).toBeFocused();
  const login = page.getByRole("button", { name: "로그인", exact: true });
  await login.click();
  const account = page.getByRole("dialog", { name: "TABLE NO. 5 계정" });
  await account.getByLabel("아이디").fill("shell_audit_user");
  await account.getByLabel("비밀번호").fill("synthetic invalid passphrase");
  await account
    .getByRole("button", { name: "계정으로 로그인", exact: true })
    .click();
  const error = account.getByRole("alert");
  await expect(error).toContainText("아이디 또는 비밀번호");
  await expect(error).toHaveCSS("position", "static");
  await expect(account.getByLabel("아이디")).toHaveValue("shell_audit_user");
  await page.screenshot({ path: info.outputPath("auth-inline-320.png") });
  await page.keyboard.press("Escape");
  await expect(login).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});

test("the first login dialog shows a pending check instead of a false retry", async ({
  page,
}) => {
  let unblock = () => {};
  const wait = new Promise<void>((resolve) => {
    unblock = resolve;
  });
  await page.route("**/api/account", async (route) => {
    await wait;
    await route.continue();
  });
  await page.goto("/");
  await page.getByRole("button", { name: "로그인", exact: true }).click();
  const account = page.getByRole("dialog", { name: "TABLE NO. 5 계정" });
  await expect(account.getByRole("status")).toContainText("계정 상태 확인 중");
  await expect(
    account.getByRole("button", { name: "계정 상태 다시 불러오기" }),
  ).toHaveCount(0);
  unblock();
  await expect(
    account.getByRole("button", { name: "계정으로 로그인" }),
  ).toBeVisible();
});
