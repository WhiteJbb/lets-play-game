import type { Page } from "@playwright/test";
export async function chooseWaitingGame(page: Page, id: string) {
  await page.getByRole("button", { name: "게임 변경", exact: true }).click();
  await page
    .getByRole("dialog", { name: "게임 고르기" })
    .locator(`button[data-game="${id}"]`)
    .click();
}
