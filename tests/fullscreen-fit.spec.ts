import { chooseOption } from "./table-select-driver.ts";
import { memberName } from "./fixtures/nickname.ts";
import { swipeYut } from "./yut-input.ts";
import { expect, test, type Locator, type Page } from "@playwright/test";

const button = (page: Page, label: string) =>
  page.getByRole("button", { name: label, exact: true });
const stage = (page: Page) => page.locator(".roomStage");
const inTable = async (target: Locator) => {
  await expect(target).toBeInViewport({ ratio: 0.99 });
  const size = await target.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const header = el.closest(".roomStage")!.querySelector(".roomTitle")!;
    return {
      top: r.top,
      header: header.getBoundingClientRect().bottom,
      bottom: r.bottom,
      height: innerHeight,
    };
  });
  expect(size.top).toBeGreaterThanOrEqual(size.header - 1);
  expect(size.bottom).toBeLessThanOrEqual(size.height + 1);
};
const viewportFits = async (page: Page) => {
  await expect
    .poll(() => stage(page).evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(1);
};
async function preview(page: Page, game: string, count: number) {
  await page.goto("http://127.0.0.1:4318/debug");
  await page.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
  await chooseOption(page.getByLabel("미리볼 게임"), game);
  await chooseOption(page.getByLabel("플레이 인원"), { label: count + "명" });
  await button(page, "게임 시작").click();
  await expect(page.locator(".play")).toHaveAttribute("data-game", game);
}

test("six-seat short desktop Yacht and Stud bring legal actions into native fullscreen", async ({
  browser,
}) => {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    screen: { width: 1280, height: 720 },
  });
  try {
    await preview(page, "yacht", 6);
    await button(page, "전체 화면").click();
    await expect(stage(page)).toHaveAttribute("data-fullscreen", "native");
    await inTable(button(page, "주사위 굴리기"));
    await button(page, "주사위 굴리기").click();
    await inTable(button(page, "다시 굴리기"));
    await inTable(page.locator(".yachtDieControl").last());
    await viewportFits(page);
    await page.evaluate(() => document.exitFullscreen());
    await expect(stage(page)).toHaveAttribute("data-fullscreen", "normal");
    await button(page, "전체 화면").click();
    await expect(stage(page)).toHaveAttribute("data-fullscreen", "native");
    await button(page, "전체 화면 종료").click();

    await preview(page, "stud", 6);
    const current = page.locator(".tableSeat.seatTurn .seatTop strong");
    if (await current.count()) {
      const name = (await current.first().textContent())?.trim();
      if (name)
        await page
          .locator(".soloSeats button")
          .filter({ hasText: name })
          .click();
    }
    await button(page, "전체 화면").click();
    await expect(stage(page)).toHaveAttribute("data-fullscreen", "native");
    await inTable(page.locator(".cardCourt .hand .card").last());
    const legal = page.locator(".dock button:enabled");
    if (await legal.count()) await inTable(legal.first());
    await viewportFits(page);
  } finally {
    await page.close();
  }
});

test("short touch landscape keeps the real Gomoku board, precision legend and Yacht roll usable", async ({
  browser,
}) => {
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: "reduce",
  });
  await page.addInitScript(() =>
    Object.defineProperty(Element.prototype, "requestFullscreen", {
      configurable: true,
      value: undefined,
    }),
  );
  try {
    await preview(page, "gomoku", 2);
    await button(page, "전체 화면").tap();
    await expect(stage(page)).toHaveAttribute("data-fullscreen", "focus");
    const board = page.locator(".woodGrid");
    const r = await board.boundingBox();
    expect(r).not.toBeNull();
    expect(Math.abs(r!.width - r!.height)).toBeLessThan(2);
    await inTable(board);
    await inTable(button(page, "두 번 눌러 두기"));
    const center = button(page, "8열 8행");
    await center.tap();
    await expect(board.locator('[data-hit="true"] .dark')).toHaveCount(1);
    await button(page, "집중 모드 종료").tap();
    await expect(stage(page)).toHaveAttribute("data-fullscreen", "normal");

    await preview(page, "yacht", 6);
    await button(page, "전체 화면").tap();
    await expect(stage(page)).toHaveAttribute("data-fullscreen", "focus");
    await inTable(button(page, "주사위 굴리기"));
    await button(page, "주사위 굴리기").tap();
    await inTable(button(page, "다시 굴리기"));
    await viewportFits(page);
  } finally {
    await page.close();
  }
});

test("friend-room chess stays synchronized while only one seat enters native fullscreen", async ({
  browser,
}) => {
  const host = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    screen: { width: 1280, height: 720 },
  });
  const guest = await browser.newPage({
    viewport: { width: 1152, height: 768 },
  });
  try {
    const origin = "http://127.0.0.1:4317";
    expect(
      (
        await host.request.post(origin + "/api/register", {
          headers: { Origin: origin },
          data: {
            username: "fit_chess_host",
            password: "test only fullscreen fit password",
            inviteCode: process.env.HANPAN_TEST_INVITE,
          },
        })
      ).status(),
    ).toBe(201);
    await host.bringToFront();
    await host.goto(origin);
    await button(host, "체스 2인").click();
    await memberName(host, "참새");
    await host
      .getByRole("dialog")
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    const code = host.locator(".copy b");
    await expect(code).toHaveText(/^[A-Z2-9]{6}$/);
    const link = origin + "/?room=" + (await code.textContent())!.trim();
    await expect(host).toHaveURL(link);
    await guest.bringToFront();
    await guest.goto(link, { waitUntil: "domcontentloaded" });
    await guest.getByLabel("닉네임").fill("고래");
    await button(guest, "입장하기").click();
    await expect(
      guest.locator(".waitingSeat").filter({ hasText: "참새" }),
    ).toBeVisible();
    await host.bringToFront();
    await button(host, "게임 시작").click();
    const chessboard = host.getByRole("group", { name: "체스판" });
    await expect(chessboard).toBeVisible();
    const normal = (await chessboard.boundingBox())!;
    await button(host, "전체 화면").click();
    await expect(stage(host)).toHaveAttribute("data-fullscreen", "native");
    await expect(stage(guest)).toHaveAttribute("data-fullscreen", "normal");
    await inTable(chessboard);
    expect((await chessboard.boundingBox())!.width).toBeGreaterThan(
      normal.width * 1.15,
    );
    await host.locator('[data-square="e2"]').click();
    await host.locator('[data-square="e4"]').click();
    await expect(guest.locator('[data-square="e4"] .man')).toHaveCount(1);
    await host.evaluate(() => document.exitFullscreen());
    await expect(stage(host)).toHaveAttribute("data-fullscreen", "normal");
    await button(host, "전체 화면").click();
    await expect(stage(host)).toHaveAttribute("data-fullscreen", "native");
    await expect(host.locator('[data-square="e4"] .man')).toHaveCount(1);
    await viewportFits(host);
  } finally {
    await host.close();
    await guest.close();
  }
});

test("a short desktop Sevens table exposes the only legal card in an eight-card opening hand", async ({
  browser,
}) => {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    screen: { width: 1280, height: 720 },
  });
  // Feed the preview's actual shuffle a deterministic value that deals the
  // diamond seven to seat six, which starts with eight cards in a six-seat game.
  await page.addInitScript(() => {
    const values = crypto.getRandomValues.bind(crypto);
    Object.defineProperty(crypto, "getRandomValues", {
      configurable: true,
      value: (array: Uint32Array) => {
        if (!(array instanceof Uint32Array) || array.length !== 1)
          return Reflect.apply(values, crypto, [array]);
        array[0] = 37;
        return array;
      },
    });
  });
  try {
    await preview(page, "sevens", 6);
    const player = page.locator(".tableSeat.seatTurn .seatTop strong");
    const name = (await player.textContent())!.trim();
    await page.locator(".soloSeats button").filter({ hasText: name }).click();
    await expect(page.locator(".cardCourt .hand")).toHaveAttribute(
      "data-hand-size",
      "8",
    );
    await button(page, "전체 화면").click();
    await expect(stage(page)).toHaveAttribute("data-fullscreen", "native");
    const opener = page.locator(".hand button:enabled");
    await expect(opener).toHaveCount(1);
    await inTable(opener);
    await opener.click();
    await expect(page.locator(".sevenScene .laid")).toHaveCount(1);
    await viewportFits(page);
  } finally {
    await page.close();
  }
});

test("a tall fullscreen Yut board grows while its separate finish gate stays visible", async ({
  browser,
}) => {
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
    screen: { width: 1920, height: 1080 },
  });
  try {
    await preview(page, "yut", 4);
    const board = page.getByRole("group", { name: "윷판" });
    await expect(board).toBeVisible();
    const before = (await board.boundingBox())!;
    await button(page, "전체 화면").click();
    await expect(stage(page)).toHaveAttribute("data-fullscreen", "native");
    const larger = (await board.boundingBox())!;
    expect(larger.width).toBeGreaterThan(before.width * 1.45);
    expect(Math.abs(larger.width - larger.height)).toBeLessThan(2);
    await inTable(board);
    await inTable(page.locator("[data-yut-finish]"));
    await inTable(button(page, "윷 던지기"));
    const beforeMove = await stage(page)
      .locator("main")
      .getAttribute("data-revision");
    await swipeYut(page);
    await expect(stage(page).locator("main")).not.toHaveAttribute(
      "data-revision",
      beforeMove!,
    );
  } finally {
    await page.close();
  }
});
