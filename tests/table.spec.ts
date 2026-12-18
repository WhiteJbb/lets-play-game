import { memberName } from "./fixtures/nickname.ts";
import { chooseWaitingGame } from "./waiting-choice.ts";
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { catalog, ids } from "../shared/games.ts";

const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const phone = {
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
};
async function join(guest: Page, url: string, name: string) {
  await guest.goto(url);
  await guest.getByLabel("닉네임").fill(name);
  await btn(guest, "입장하기").click();
  await expect(guest.locator(".roomTitle")).toBeVisible();
}
async function fit(p: Page) {
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
}
test("invite, refresh on a phone, complete 12 rounds, rematch and navigate every table", async ({
  browser,
  page: a,
}, info) => {
  const b = await browser.newPage(phone);
  const pages = [a, b];
  const errors: string[] = [];
  pages.forEach((p) => p.on("pageerror", (err) => errors.push(err.message)));
  const signup = await a.request.post("/api/register", {
    headers: { Origin: "http://127.0.0.1:4317" },
    data: {
      username: "table_host",
      password: "game smoke passphrase",
      inviteCode: process.env.HANPAN_TEST_INVITE,
    },
  });
  expect(signup.status()).toBe(201);
  await a.goto("/");
  await a
    .getByRole("button", { name: "요트 다이스 2–6인", exact: true })
    .click();
  await memberName(a, "민트");
  await a
    .getByRole("dialog")
    .getByRole("button", { name: "방 만들기", exact: true })
    .click();
  await expect(a.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
  const link = a.url();
  await b.goto("/");
  await b
    .getByRole("textbox", { name: /방 코드/ })
    .fill(new URL(link).searchParams.get("room")!);
  await btn(b, "입장").click();
  const admission = b.getByRole("dialog", { name: "방 입장" });
  await admission.getByLabel("닉네임").fill("망고");
  await admission
    .getByRole("button", { name: "입장하기", exact: true })
    .click();
  await expect(b.locator(".roomTitle")).toBeVisible();
  await btn(a, "게임 시작").click();
  await btn(a, "주사위 굴리기").click();
  const dice = a.locator(".dice button");
  await dice.first().click();
  await expect(dice.first()).toHaveAttribute("aria-pressed", "true");
  await btn(a, "다시 굴리기").click();
  await expect(a.locator(".fieldTop")).toContainText("1회 남음");
  await b.reload();
  await expect(b.locator(".fieldTop")).toContainText("1회 남음");
  await expect(b.locator(".dice button").first()).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(b.locator(".sheet td button")).toHaveCount(0);
  await fit(a);
  await fit(b);
  await a.screenshot({ path: info.outputPath("pc.png") });
  for (let j = 0; j < 24; j++) {
    const p = pages[j % 2];
    if (j) await btn(p, "주사위 굴리기").click();
    if (j === 1) await p.screenshot({ path: info.outputPath("phone.png") });
    const scores = p.locator(".sheet td button");
    await expect(scores).toHaveCount(12 - Math.floor(j / 2));
    if ((await scores.first().innerText()) === "0")
      p.once("dialog", (d) => d.accept());
    await scores.first().click();
  }
  for (const p of pages)
    await expect(p.locator(".winner")).toContainText(/승리|무승부/);
  await btn(a, "다시 하기").click();
  await expect(a.locator(".winner")).toHaveCount(0);
  await expect(b.locator(".fieldTop")).toContainText("1 / 12");
  for (const id of [
    ...ids.filter((i) => i !== "yacht" && i !== "hearts" && i !== "oldmaid"),
    "hearts",
    "oldmaid",
  ] as const) {
    if (await a.locator(".winner").count()) await btn(a, "대기실로").click();
    else {
      await btn(a, "현재 판 중단하기").click();
      await a
        .getByRole("alertdialog")
        .getByRole("button", { name: "판 끝내기", exact: true })
        .click();
    }
    await chooseWaitingGame(a, id);
    await expect(b.locator(".roomTitle h1")).toHaveText(catalog[id].name);
    if (id === "hearts")
      for (const player of ["여울", "누리"]) {
        const extra = await browser.newPage(phone);
        await join(extra, link, player);
        pages.push(extra);
      }
    await btn(a, "게임 시작").click();
    await expect(b.locator(".fieldTop")).toBeVisible();
    await expect(a.locator(".fieldTop")).toBeVisible();
    await fit(a);
    await fit(b);
    if (id === "stud")
      await b.screenshot({ path: info.outputPath("stud.png") });
    if (id === "stud" || id === "one" || id === "blackjack") {
      // Drive only the acting player's visible controls. Synchronize on the
      // revision, not a fixed timeout: the same person may have two turns.
      for (let i = 0; i < 300 && !(await a.locator(".winner").count()); i++) {
        const actor = (await a.locator(".fieldTop .your").isVisible()) ? a : b;
        const rev = await actor.locator("main").getAttribute("data-revision");
        if (id === "one") {
          const cards = actor.locator(".paper:enabled");
          const suit = actor.locator(".suitTile:enabled");
          const draw = actor.locator(".cardStockAction:enabled");
          if (await suit.count()) await suit.first().click();
          else if (await cards.count()) await cards.first().click();
          else if (await draw.count()) await draw.click();
          else await actor.locator(".dock button:enabled").first().click();
        } else if (id === "blackjack") await btn(actor, "그만 받기").click();
        else await actor.getByRole("button", { name: /^(체크|콜 )/ }).click();
        for (const p of [a, b])
          await expect(p.locator("main")).not.toHaveAttribute(
            "data-revision",
            rev!,
          );
      }
      await expect(a.locator(".winner")).toBeVisible();
    }
  }
  expect(errors).toEqual([]);
  for (const p of pages.slice(1)) await p.close();
});
