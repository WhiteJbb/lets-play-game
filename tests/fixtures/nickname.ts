import { expect, type Page } from "@playwright/test";
/** Fixture naming after registration; the authenticated room has no nickname input. */
export async function memberName(page: Page, name: string) {
  await expect(page.getByLabel("닉네임", { exact: true })).toHaveCount(0);
  const origin = new URL(page.url()).origin;
  const res = await page.request.post(origin + "/api/account/nickname", {
    headers: { Origin: origin },
    data: { displayName: name },
  });
  expect(res.status()).toBe(200);
}
