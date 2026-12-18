import type { Locator } from "@playwright/test";

/** Exercise the visible dropdown, rather than mutate the control behind it. */
export async function chooseOption(
  control: Locator,
  choice: string | { label: string },
) {
  // Keep the helper usable while separate game branches finish migrating.
  if (await control.evaluate((node) => node.tagName === "SELECT")) {
    await control.selectOption(choice);
    return;
  }
  await control.click();
  const id = await control.getAttribute("aria-controls");
  if (!id) throw Error("Dropdown did not open");
  const menu = control.page().locator(`[id=${JSON.stringify(id)}]`);
  await (
    typeof choice === "string"
      ? menu.locator(`[role="option"][data-value=${JSON.stringify(choice)}]`)
      : menu.getByRole("option", { name: choice.label, exact: true })
  ).click();
}
