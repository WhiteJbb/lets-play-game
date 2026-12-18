import { memberName } from "./fixtures/nickname.ts";
import { prepareOldMaid } from "./old-maid-input.ts";
import { swipeYut } from "./yut-input.ts";
import { chooseWaitingGame } from "./waiting-choice.ts";
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
const btn = (p: Page, name: string | RegExp) =>
  p.getByRole("button", { name, exact: typeof name === "string" });
const mobile = {
  viewport: { width: 360, height: 800 },
  isMobile: true,
  hasTouch: true,
};
const cell = (p: Page, key: string) => p.locator('[data-square="' + key + '"]');
const act = async (p: Page, a: string, b: string) => {
  await cell(p, a).click();
  await expect(cell(p, b)).toHaveClass(/target/);
  await cell(p, b).click();
};
const fits = async (p: Page) =>
  expect(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
test("live classics: 2/4 seats, hidden draws and real moves from both perspectives", async ({
  page: a,
  browser,
}, info) => {
  const signup = await a.request.post("/api/register", {
    headers: { Origin: new URL(info.project.use.baseURL!).origin },
    data: {
      username: "classic_host",
      password: "four classics passphrase",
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
  const guests: Page[] = [];
  const join = async (name: string) => {
    const p = await browser.newPage(mobile);
    guests.push(p);
    await p.goto(a.url());
    await p.getByLabel("닉네임").fill(name);
    await btn(p, "입장하기").click();
    await expect(p.locator(".roomTitle")).toBeVisible();
    return p;
  };
  const choose = async (id: string) => chooseWaitingGame(a, id);
  const start = async () => btn(a, "게임 시작").click();
  const stop = async () => {
    await btn(a, "현재 판 중단하기").click();
    await a
      .getByRole("alertdialog")
      .getByRole("button", { name: "판 끝내기", exact: true })
      .click();
  };
  try {
    const b = await join("망고");
    await choose("chess");
    await start();
    await a.setViewportSize({ width: 1280, height: 880 });
    await expect(a.locator(".chessFrame")).toBeVisible();
    await a
      .locator(".felt")
      .screenshot({ path: info.outputPath("chess-pc.png") });
    await act(a, "f2", "f3");
    await expect(cell(b, "e7")).toBeEnabled();
    await b.reload();
    await act(b, "e7", "e5");
    await act(a, "g2", "g4");
    await b
      .locator(".felt")
      .screenshot({ path: info.outputPath("chess-phone.png") });
    await act(b, "d8", "h4");
    await expect(a.locator(".winner")).toContainText("체크메이트");
    await a.screenshot({ path: info.outputPath("chess-result-pc.png") });
    await expect(a.locator(".rankFinishReceipt")).toHaveCount(0);
    await expect(a.locator(".rankPending")).toContainText(
      "계정 보상에는 반영되지 않아요.",
    );
    await fits(b);
    await btn(a, "대기실로").click();
    await choose("janggi");
    await start();
    await act(a, "a4", "a5");
    await expect(cell(b, "a7")).toBeEnabled();
    await b.setViewportSize({ width: 320, height: 796 });
    await b.keyboard.press("Tab");
    await expect(b.getByRole("group", { name: "장기판" })).toBeVisible();
    await b
      .locator(".felt")
      .screenshot({ path: info.outputPath("janggi-phone.png") });
    await fits(b);
    await btn(b, "한 수 쉼").click();
    await btn(a, "한 수 쉼 · 무승부").click();
    await expect(b.locator(".winner")).toContainText("무승부");
    await btn(a, "대기실로").click();
    await choose("yut");
    const c = await join("구름");
    await expect(btn(a, "1명 더 필요해요")).toBeDisabled();
    await join("달빛");
    await start();
    await expect(a.getByRole("group", { name: "윷판" })).toBeVisible();
    await expect(a.getByLabel("팀별 완주")).toContainText("0/4");
    do {
      const rev = await a.locator("main").getAttribute("data-revision");
      await swipeYut(a);
      await expect(a.locator("main")).not.toHaveAttribute(
        "data-revision",
        rev!,
      );
    } while (
      (await a.locator(".fieldTop strong").textContent())?.includes("던지세요")
    );
    await btn(a, /새 말 꺼내기/).click();
    await a
      .locator(".felt")
      .screenshot({ path: info.outputPath("yut-pc.png") });
    await a.locator(".yutChoices button").first().click();
    await expect(c.locator(".bluePawn")).toHaveCount(1);
    await c.setViewportSize({ width: 390, height: 844 });
    await fits(c);
    await c
      .locator(".felt")
      .screenshot({ path: info.outputPath("yut-phone.png") });
    await stop();
    await choose("oldmaid");
    await start();
    await prepareOldMaid([a, ...guests]);
    await expect(a.locator(".fieldTop")).toContainText("뽑기");
    await expect(b.getByLabel("도둑잡기 뽑기대")).toBeVisible();
    const pages = [a, ...guests];
    const draw = async () => {
      const actor =
        pages[
          (
            await Promise.all(
              pages.map((p) => p.locator(".fieldTop .your").isVisible()),
            )
          ).indexOf(true)
        ];
      const rev = await actor.locator("main").getAttribute("data-revision");
      await expect(
        actor.locator(".maidFan [data-rank],.tableSeat [data-rank]"),
      ).toHaveCount(0);
      await expect(actor.locator(".maidFan .back").first()).toBeVisible();
      await actor.locator(".maidFan button").first().click();
      await Promise.all(
        pages.map((p) =>
          expect(p.locator("main")).not.toHaveAttribute("data-revision", rev!),
        ),
      );
      return actor;
    };
    const first = await draw();
    await expect(first.locator(".privateReceipt")).toBeVisible();
    for (const p of pages.filter((p) => p !== first))
      await expect(p.locator(".privateReceipt")).toHaveCount(0);
    await fits(b);
    await b
      .locator(".felt")
      .screenshot({ path: info.outputPath("oldmaid-phone.png") });
    await draw();
  } finally {
    for (const guest of guests) await guest.close();
  }
});
