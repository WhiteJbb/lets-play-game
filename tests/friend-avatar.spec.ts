import { test, expect, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import express from "express";
import sharp from "sharp";
import { createApp } from "../server/app.ts";

const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });

test("friends see profile save, replacement, removal and invitation avatars live on PC", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(120000);
  const signupInviteCode = randomBytes(32).toString("base64url");
  const running = createApp({ dbPath: ":memory:", signupInviteCode });
  running.app.use(express.static("dist"));
  running.server.listen(0, "127.0.0.1");
  await once(running.server, "listening");
  const address = running.server.address();
  if (!address || typeof address === "string") throw Error("fixture");
  const origin = `http://127.0.0.1:${address.port}`;
  const peer = await browser.newPage({
    viewport: { width: 1280, height: 720 },
  });
  const errors: string[] = [];
  for (const p of [page, peer])
    p.on("pageerror", (e) => errors.push(e.message));
  async function member(p: Page, username: string) {
    const response = await p.request.post(origin + "/api/register", {
      headers: { Origin: origin },
      data: {
        username,
        password: "private test passphrase",
        inviteCode: signupInviteCode,
      },
    });
    expect(response.status()).toBe(201);
    await p.goto(origin);
    await expect(button(p, "친구")).toBeVisible();
  }
  async function photo(p: Page, color: string) {
    const editor = p.locator(".accountProfileEditor");
    if (!(await editor.evaluate((node) => (node as HTMLDetailsElement).open)))
      await editor.locator(":scope > summary").click();
    const buffer = await sharp({
      create: { width: 120, height: 100, channels: 3, background: color },
    })
      .png()
      .toBuffer();
    await p
      .getByLabel("프로필 사진 파일")
      .setInputFiles({ name: "portrait.png", mimeType: "image/png", buffer });
    await button(p, "사진 저장").click();
    await expect(p.getByText("프로필 사진을 저장했어요.")).toBeVisible();
  }
  const row = (p: Page, name: string) =>
    p.locator(".friendRow").filter({ hasText: "@" + name });
  const avatar = (p: Page, name: string) =>
    row(p, name).locator(".friendAvatar");
  async function loaded(p: Page, name: string) {
    await expect(avatar(p, name)).toHaveAttribute("data-avatar-kind", "photo");
    await expect
      .poll(() =>
        avatar(p, name)
          .locator("img")
          .evaluate(
            (im: HTMLImageElement) => im.complete && im.naturalWidth === 256,
          ),
      )
      .toBe(true);
  }
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await member(page, "host_photo");
    await member(peer, "pal_photo");
    await button(page, "친구").click();
    await page.getByLabel("친구 아이디").fill("pal_photo");
    await button(page, "요청 보내기").click();
    await button(peer, "친구").click();
    await expect(avatar(peer, "host_photo")).toHaveAttribute(
      "data-avatar-kind",
      "person",
    );
    await button(peer, "수락").click();
    await expect(avatar(page, "pal_photo")).toHaveAttribute(
      "data-avatar-kind",
      "person",
    );
    await button(peer, "친구 창 닫기").click();
    await button(peer, "내 전적").click();
    await photo(peer, "#587ca4");
    await loaded(page, "pal_photo");
    const old = await avatar(page, "pal_photo")
      .locator("img")
      .getAttribute("src");
    await photo(peer, "#9c604e");
    await loaded(page, "pal_photo");
    await expect(avatar(page, "pal_photo").locator("img")).not.toHaveAttribute(
      "src",
      old!,
    );
    for (const [width, height] of [
      [1280, 720],
      [1920, 1080],
    ]) {
      await page.setViewportSize({ width, height });
      const box = await avatar(page, "pal_photo").boundingBox();
      expect(box?.width).toBe(42);
      expect(box?.height).toBe(42);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.screenshot({ path: info.outputPath(`friends-${width}.png`) });
    }
    await button(peer, "사진 삭제").click();
    await expect(avatar(page, "pal_photo")).toHaveAttribute(
      "data-avatar-kind",
      "person",
    );
    await photo(peer, "#638458");
    await loaded(page, "pal_photo");
    await button(peer, "계정 창 닫기").click();
    await button(page, "친구 창 닫기").click();
    await page
      .getByRole("button", { name: "요트 다이스 2–6인", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await page.getByRole("button", { name: "빈 자리 2 · 친구 초대" }).click();
    await loaded(page, "pal_photo");
    await page.screenshot({
      path: info.outputPath("invite-picker-avatar.png"),
    });
    await button(page, "초대하기").click();
    await expect(
      peer.getByRole("region", { name: "받은 게임 초대" }),
    ).toBeVisible();
    await button(peer, "초대 보기").click();
    await button(peer, "입장하기").click();
    await expect(peer.locator(".roomTitle")).toBeVisible();
    // Broken image responses degrade to a person icon, never initials or a broken image.
    await page.route("**/api/avatars/*", (route) => route.abort());
    await page.reload();
    await button(page, "친구").click();
    await expect(avatar(page, "pal_photo")).toHaveAttribute(
      "data-avatar-kind",
      "person",
    );
    expect(errors).toEqual([]);
  } finally {
    await peer.close();
    await running.stop();
  }
});
