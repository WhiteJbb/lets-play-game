import { expect, test } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { createApp } from "../server/app.ts";

test("member edits profile once; room entry uses saved name and guest still types", async ({
  browser,
}, info) => {
  const inviteCode = randomBytes(32).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: inviteCode,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error("address");
  const origin = "http://127.0.0.1:" + addr.port;
  const host = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    }),
    member = await browser.newPage(),
    guest = await browser.newPage();
  try {
    for (const [page, username, name] of [
      [host, "fixture_host", "모카"],
      [member, "fixture_peer", "라떼"],
    ] as const) {
      const register = await page.request.post(origin + "/api/register", {
        headers: { Origin: origin },
        data: { username, password: "fixture long passphrase", inviteCode },
      });
      expect(register.status()).toBe(201);
      await page.goto(origin);
      await page.getByRole("button", { name: "내 전적", exact: true }).click();
      await page.locator(".accountProfileEditor > summary").click();
      await page.getByRole("button", { name: "닉네임 변경" }).click();
      await expect(page.getByLabel("프로필 사진 파일")).toBeHidden();
      const nickname = page.getByRole("textbox", {
        name: "프로필 닉네임",
        exact: true,
      });
      await nickname.fill("12345678901");
      await expect(
        page.getByText("닉네임 1~10자 · 11 / 10자 (10자 이하로 줄여 주세요.)"),
      ).toBeVisible();
      await expect(
        page.getByRole("button", { name: "저장", exact: true }),
      ).toBeDisabled();
      await page
        .getByRole("textbox", { name: "프로필 닉네임", exact: true })
        .fill(name);
      await page.getByRole("button", { name: "저장", exact: true }).click();
      await expect(page.getByText("닉네임을 저장했어요.")).toBeVisible();
      if (page === host)
        await page.screenshot({ path: info.outputPath("profile-saved.png") });
      await page.getByRole("button", { name: "계정 창 닫기" }).click();
    }
    await host.getByRole("button", { name: /원카드 2/ }).click();
    await expect(host.getByLabel("닉네임", { exact: true })).toHaveCount(0);
    await host.getByRole("button", { name: "방 만들기", exact: true }).click();
    await expect(host.locator(".waitingSeating")).toContainText("모카");
    await member.goto(host.url());
    await expect(member.getByLabel("닉네임", { exact: true })).toHaveCount(0);
    await member.getByRole("button", { name: "입장하기", exact: true }).click();
    await expect(host.locator(".waitingSeating")).toContainText("라떼");
    await guest.goto(host.url());
    await guest.getByLabel("닉네임", { exact: true }).fill("손님");
    await guest.getByRole("button", { name: "입장하기", exact: true }).click();
    await expect(host.locator(".waitingSeating")).toContainText("손님");
    await host.screenshot({ path: info.outputPath("room-nicknames.png") });
  } finally {
    await Promise.all([host.close(), member.close(), guest.close()]);
    await stop();
  }
});
