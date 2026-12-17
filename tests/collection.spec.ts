import { expect, test } from "@playwright/test";
import { catalog, ids } from "../shared/games.ts";

test("collection title, case rail, board category and keyboard rulebook discovery", async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "TABLE No. 5", exact: true }),
  ).toBeVisible();
  const rail = page.locator(".collectionRail");
  await expect(rail.locator(".gameJacket")).toHaveCount(ids.length);
  const prev = page.getByRole("button", { name: "이전 게임 보기" });
  const next = page.getByRole("button", { name: "다음 게임 보기" });
  await expect(prev).toBeDisabled();
  await page
    .locator(".clubPhoto img")
    .evaluate(async (image: HTMLImageElement) => image.decode());
  await page.screenshot({
    path: info.outputPath("title-desktop.png"),
    fullPage: true,
  });
  await next.click();
  await expect(prev).toBeEnabled();
  await expect
    .poll(() => rail.evaluate((el) => el.scrollLeft))
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: "보드", exact: true }).click();
  await expect(rail.locator(".gameJacket")).toHaveCount(
    ids.filter((id) => catalog[id].kind === "보드").length,
  );
  await expect(prev).toBeDisabled();
  const chess = rail.getByRole("button", { name: "체스 2인", exact: true });
  await chess.focus();
  await page.keyboard.press("Enter");
  const detail = page.getByRole("dialog", { name: "체스" });
  await expect(detail).toBeVisible();
  await expect(detail.getByText("보드 · 2인")).toBeVisible();
  await expect(
    detail.getByRole("button", { name: "로그인하러 가기" }),
  ).toBeVisible();
  await expect(
    detail.getByRole("button", { name: "방 만들기", exact: true }),
  ).toHaveCount(0);
  await detail.getByRole("button", { name: "게임 방법", exact: true }).click();
  await expect(page.locator(".ruleReader")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    detail.getByRole("button", { name: "게임 방법", exact: true }),
  ).toBeFocused();
  await detail.getByRole("button", { name: "로그인하러 가기" }).click();
  await expect(
    page.getByRole("heading", { name: "TABLE NO. 5 계정" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "계정 창 닫기" }).click();
  await expect(detail).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(chess).toBeFocused();
  await rail
    .getByRole("button", { name: "체스 게임 방법", exact: true })
    .click();
  await expect(page.locator(".ruleReader")).toBeVisible();
  await expect(page.locator(".entryDialog")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page
    .locator(".collection")
    .screenshot({ path: info.outputPath("board-cases.png") });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    1440,
  );
});

test("the shelf uses local printed type and defers photos until a cover is on screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const photos: string[] = [];
  const remote: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.host !== "127.0.0.1:4317" && url.protocol === "https:")
      remote.push(url.href);
    if (/\/assets\/cover-.*\.webp$/.test(url.pathname))
      photos.push(url.pathname);
  });

  // Even with the socket unavailable, title, type and vector covers work.
  const socket = "**/socket.io/**";
  await page.route(socket, (route) => route.abort());
  await page.goto("/");
  await expect(page.locator(".collectionRail .gameJacket")).toHaveCount(
    ids.length,
  );
  await expect(
    page.getByRole("button", { name: "입장", exact: true }),
  ).toBeDisabled();
  await page.evaluate(() => document.fonts.ready.then(() => true));
  expect(
    await page.evaluate(() =>
      [...document.fonts]
        .filter((face) => face.status === "loaded")
        .map((face) => face.family)
        .sort(),
    ),
  ).toEqual(["T5 Press", "T5 Print KR"]);
  expect(photos).toEqual([]);
  expect(remote).toEqual([]);

  await page.unroute(socket);
  await page.reload();
  await expect(page.getByText("연결됨", { exact: true })).toBeVisible();
  const yacht = page.locator('.gameJacket[data-game="yacht"]');
  await yacht.scrollIntoViewIfNeeded();
  await expect(yacht.locator('.jacketPhoto[data-ready="true"]')).toBeVisible();
  expect(photos.some((path) => path.includes("cover-yacht"))).toBe(true);
  expect(photos.some((path) => /cover-(chess|yut)/.test(path))).toBe(false);
  await expect(yacht.locator(".jacketMotif")).toHaveCSS("visibility", "hidden");
  const trigger = page.getByRole("button", {
    name: "요트 다이스 2–6인",
    exact: true,
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await trigger.hover();
  await expect(yacht).toHaveCSS("transform", "matrix(1, 0, 0, 1, 0, -3)");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(yacht).toHaveCSS("transform", "none");
  await expect(yacht.locator(".jacketPhoto")).toHaveCSS(
    "transition-duration",
    "0s",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("narrow lobby returns a rejected code to the editable field without saving the nickname", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/");
  await expect(page.locator(".clubLobby form")).toHaveCount(1);
  await expect(page.getByLabel("닉네임")).toHaveCount(0);
  const code = page.getByRole("textbox", { name: /방 코드/ });
  const join = page.getByRole("button", { name: "입장", exact: true });
  await code.fill("ZZZZZZ");
  await join.click();
  const sheet = page.getByRole("dialog", { name: "방 입장" });
  const name = sheet.getByLabel("닉네임");
  await expect(name).toBeFocused();
  await name.fill("체리");
  await page.keyboard.press("Escape");
  await expect(code).toBeFocused();
  await expect(code).toHaveValue("ZZZZZZ");
  // A draft typed in this visit can be sent with the code without asking for
  // it a second time; it still isn't a remembered name until the room opens.
  await join.click();
  await expect(page.getByRole("alert")).toContainText("방을 찾지 못했어요");
  await expect(sheet).toHaveCount(0);
  await expect(code).toBeFocused();
  await expect(code).toHaveValue("ZZZZZZ");
  await expect(code).toHaveAttribute("aria-invalid", "true");
  expect(
    await page.evaluate(() => localStorage.getItem("hanpan.name")),
  ).toBeNull();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
});
