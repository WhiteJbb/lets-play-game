import { expect, type Page } from "@playwright/test";
/** Exercise initial matching via visible, owned faces. No hidden state injection. */
export async function prepareOldMaid(pages: Page[], debug = false) {
  await expect(pages[0].locator(".maidStage")).toBeVisible();
  for (let safety = 0; safety < 27; safety++) {
    if (!(await pages[0].locator('.maidStage[data-preparing="true"]').count()))
      return;
    let discarded = false;
    for (const page of pages) {
      if (debug)
        await page
          .getByRole("group", { name: "조작할 좌석" })
          .getByRole("button", { name: /차례/ })
          .click();
      const faces = await page
        .locator(".maidOwnSlot .card")
        .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("data-rank")));
      const a = faces.findIndex(
        (r, i) => r && r !== "JOKER" && faces.indexOf(r, i + 1) !== -1,
      );
      if (a < 0) continue;
      const b = faces.indexOf(faces[a], a + 1),
        rack = page.locator(".maidOwnSlot"),
        count = faces.length;
      await rack.nth(a).click();
      await rack.nth(b).click();
      await page
        .getByRole("button", { name: "한 쌍 버리기", exact: true })
        .click();
      await expect(rack).toHaveCount(count - 2);
      discarded = true;
      break;
    }
    if (!discarded)
      throw new Error(
        "Setup has pending pairs but no visible owned matching cards",
      );
  }
  await expect(pages[0].locator(".maidStage")).toHaveAttribute(
    "data-preparing",
    "false",
  );
}
