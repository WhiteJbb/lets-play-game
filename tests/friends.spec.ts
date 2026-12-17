import { test, expect, type Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { createApp } from "../server/app.ts";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

async function register(
  page: Page,
  username: string,
  origin = "/",
  signupCode = process.env.HANPAN_TEST_INVITE!,
) {
  await page.goto(origin);
  await button(page, "로그인").click();
  await button(page, "회원가입").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("아이디").fill(username);
  await dialog.getByLabel("비밀번호").fill("local test user passphrase");
  await dialog.getByLabel("가입 초대 코드").fill(signupCode);
  await button(page, "가입하기").click();
  await expect(dialog.getByRole("heading", { name: "내 전적" })).toBeVisible();
  await button(page, "계정 창 닫기").click();
  await expect(button(page, "친구")).toBeVisible();
}

test("a desktop host invites an online mobile friend without any code or auto-join", async ({
  browser,
  page,
}, info) => {
  const phone = await browser.newPage({
    viewport: { width: 360, height: 780 },
    isMobile: true,
    hasTouch: true,
  });
  const errors: string[] = [];
  for (const p of [page, phone])
    p.on("pageerror", (e) => errors.push(e.message));
  const tag = Date.now().toString(36);
  const host = "host_" + tag,
    guest = "pal_" + tag;
  try {
    await register(page, host);
    await register(phone, guest);
    await button(page, "친구").click();
    await page.getByLabel("친구 아이디").fill("@" + guest.toUpperCase());
    await button(page, "요청 보내기").click();
    await expect(page.getByText("보낸 친구 요청")).toBeVisible();
    await button(phone, "친구").click();
    await expect(phone.getByText("받은 친구 요청")).toBeVisible();
    await expect(phone.getByText("온라인", { exact: true })).toHaveCount(0);
    await button(phone, "수락").click();
    await expect(phone.getByText("온라인", { exact: true })).toBeVisible();
    await expect(page.getByText("온라인", { exact: true })).toBeVisible();
    await phone.screenshot({
      path: info.outputPath("phone-friends.png"),
      timeout: 15_000,
    });
    for (const p of [page, phone]) await button(p, "친구 창 닫기").click();

    await page
      .getByRole("button", { name: "요트 다이스 2–6인", exact: true })
      .click();

    await page.getByRole("dialog").getByLabel("닉네임").fill("모카");

    await page
      .getByRole("dialog")
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await page.evaluate(() =>
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: () => Promise.reject(new Error("Clipboard unavailable")),
        },
      }),
    );
    const share = button(page, "초대 링크 복사");
    await share.click();
    const manual = page.getByRole("dialog", { name: "초대 링크 복사" });
    await expect(
      manual.getByRole("textbox", { name: "초대 링크" }),
    ).toHaveValue(page.url());
    await page.keyboard.press("Escape");
    await expect(share).toBeFocused();
    await page.getByRole("button", { name: "빈 자리 2 · 친구 초대" }).click();
    await button(page, "초대하기").click();
    await expect(button(page, "초대 보냄")).toBeDisabled();
    await page.screenshot({
      path: info.outputPath("host-sent.png"),
      timeout: 15_000,
    });
    await button(page, "친구 창 닫기").click();

    await expect(
      phone.getByRole("region", { name: "받은 게임 초대" }),
    ).toContainText("@" + host);
    expect(new URL(phone.url()).search).toBe("");
    await expect(phone.locator(".roomTitle")).toHaveCount(0);
    expect(
      await phone.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await expect(phone.getByLabel("입장할 때 쓸 닉네임")).toHaveCount(0);
    const inviteBanner = phone.getByRole("region", { name: "받은 게임 초대" });
    const bannerSize = await inviteBanner.boundingBox();
    expect(bannerSize?.height).toBeLessThan(92);
    await button(phone, "초대 보기").click();
    await phone.getByLabel("입장할 때 쓸 닉네임").fill("모카");
    await button(phone, "입장하기").click();
    await expect(phone.getByRole("alert")).toContainText(
      "이미 사용 중인 닉네임",
    );
    await phone.getByLabel("입장할 때 쓸 닉네임").fill("라떼");
    await phone.reload();
    await expect(
      phone.getByRole("region", { name: "받은 게임 초대" }),
    ).toBeVisible();
    await button(phone, "초대 보기").click();
    await phone.getByLabel("입장할 때 쓸 닉네임").fill("라떼");
    await phone.screenshot({
      path: info.outputPath("phone-invite.png"),
      timeout: 15_000,
    });
    await button(phone, "입장하기").click();
    await expect(phone.locator(".roomTitle")).toBeVisible();
    await expect(phone).toHaveURL(page.url());
    await expect(page.locator(".waitingSeating")).toContainText("라떼");
    await expect(page.locator(".waitingSeating")).not.toContainText(guest);
    await expect(
      phone.getByRole("region", { name: "받은 게임 초대" }),
    ).toHaveCount(0);
    await phone.reload();
    await expect(phone.locator(".roomTitle")).toBeVisible();
    await expect(button(page, "게임 시작")).toBeEnabled();
    await button(page, "게임 시작").click();
    await expect(phone.locator(".felt")).toBeVisible();
    await expect(
      phone.getByRole("button", { name: "친구 초대", exact: true }),
    ).toHaveCount(0);
    await phone.close();
    await button(page, "친구").click();
    await expect(page.getByText("오프라인", { exact: true })).toBeVisible();
    await button(page, guest + " 친구 삭제").click();
    await button(page, "친구 삭제").click();
    await expect(page.getByText("@" + guest, { exact: true })).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    if (!phone.isClosed()) await phone.close();
  }
});

test("desktop seat plus opens the invitation selector, restores focus, and retains an invalid ID", async ({
  browser,
  page,
}, info) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const second = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const tag = Date.now().toString(36);
  const host = "seat_" + tag;
  const friend = "buddy_" + tag;
  // This test adds two real registrations. Keep its accounts separate from
  // the shared smoke server's production signup quota and from other tests.
  const signupCode = randomBytes(32).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: signupCode,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    if (!address || typeof address !== "object") throw Error("fixture server");
    const origin = "http://127.0.0.1:" + address.port;
    await register(page, host, origin, signupCode);
    await register(second, friend, origin, signupCode);
    const card = page.getByRole("button", { name: /^원카드 2/ });
    await card.click();
    await page.getByRole("dialog").getByLabel("닉네임").fill("모카");
    await button(page, "방 만들기").click();
    const plus = page.getByRole("button", { name: "빈 자리 2 · 친구 초대" });
    const noDuplicate = button(page, "친구 초대");
    await expect(plus).toBeInViewport({ ratio: 1 });
    await expect(
      page.getByRole("button", { name: "빈 자리 6 · 친구 초대" }),
    ).toBeInViewport({ ratio: 1 });
    await expect(
      page.getByRole("button", { name: "빈 자리 1 · 친구 초대" }),
    ).toHaveCount(0);
    await expect(noDuplicate).toHaveCount(0);
    const tools = await page.locator(".waitingControlsTools").evaluate((row) =>
      Array.from(
        row.querySelectorAll(":is(.ruleTrigger,.cardHintSwitch)"),
        (item) => {
          const { height, width, x, y } = item.getBoundingClientRect();
          return { height, width, x, y };
        },
      ),
    );
    expect(tools).toHaveLength(2);
    expect(tools[0].height).toBeGreaterThanOrEqual(44);
    expect(tools[1].height).toBeGreaterThanOrEqual(44);
    expect(Math.abs(tools[0].y - tools[1].y)).toBeLessThan(3);
    expect(tools[1].x - (tools[0].x + tools[0].width)).toBeGreaterThanOrEqual(
      4,
    );
    await page.screenshot({
      path: info.outputPath("waiting-invite-pc.png"),
      timeout: 20_000,
    });
    await plus.click();
    const dialog = page.getByRole("dialog", { name: "친구 초대" });
    await expect(dialog).toContainText("아직 추가한 친구가 없어요.");
    await page.keyboard.press("Escape");
    await expect(plus).toBeFocused();
    await expect(button(page, "초대 링크 복사")).toBeVisible();
    await button(page, "친구").click();
    const field = page.getByRole("textbox", { name: "친구 아이디" });
    await field.fill("unknown_" + tag);
    await button(page, "요청 보내기").click();
    await expect(field).toHaveAttribute("aria-invalid", "true");
    await expect(field).toHaveValue("unknown_" + tag);
    await expect(field).toBeFocused();
    await expect(page.locator("#friendTargetError")).toBeVisible();
    await field.fill(friend);
    await button(page, "요청 보내기").click();
    await expect(field).toHaveValue("");
    await button(page, "친구 창 닫기").click();
    await button(second, "친구").click();
    await button(second, "수락").click();
    await button(second, "친구 창 닫기").click();
    await plus.click();
    await expect(
      dialog.getByRole("button", { name: "초대하기" }),
    ).toBeVisible();
    await expect(
      second.getByRole("region", { name: "받은 게임 초대" }),
    ).toHaveCount(0);
    await dialog.getByRole("button", { name: "초대하기" }).click();
    await button(second, "초대 보기").click();
    await second.getByLabel("입장할 때 쓸 닉네임").fill("라떼");
    await button(second, "입장하기").click();
    await expect(second.locator(".waitingSeating")).toContainText("라떼");
    await expect(second).toHaveURL(page.url());
    await expect(
      second.getByRole("button", { name: /빈 자리 .*친구 초대/ }),
    ).toHaveCount(0);
    await expect(button(second, "친구 초대")).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: "초대하기" })).toHaveCount(
      0,
    );
    await expect(dialog).toContainText(
      "접속 중인 친구들은 이미 이 방에 있어요.",
    );
    await second.close();
    await page.keyboard.press("Escape");
    const openSeat = page.getByRole("button", {
      name: "빈 자리 3 · 친구 초대",
    });
    await openSeat.click();
    await expect(dialog).toContainText("지금 접속 중인 친구가 없어요.");
    await page.keyboard.press("Escape");
    await expect(openSeat).toBeFocused();
  } finally {
    if (!second.isClosed()) await second.close();
    await stop();
  }
});

test("guest lobby does not load social features or offer friend controls", async ({
  page,
}) => {
  const chunks: string[] = [];
  page.on("request", (r) => chunks.push(r.url()));
  await page.goto("/");
  await expect(page.getByText("연결됨", { exact: true })).toBeVisible();
  await expect(button(page, "친구")).toHaveCount(0);
  expect(chunks.filter((url) => /\/assets\/friends-/.test(url))).toEqual([]);
});
