import { memberName } from "./fixtures/nickname.ts";
import { expect, test, type Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { createApp } from "../server/app.ts";

const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });

for (const [width, height] of [
  [1280, 720],
  [1440, 900],
]) {
  test(
    "desktop " +
      width +
      ": paste a copied link, recover bad code and duplicate nickname in the right fields, then resume the same guest seat",
    async ({ browser }, info) => {
      const signUp = randomBytes(32).toString("base64url");
      const { app, server, stop } = createApp({
        dbPath: ":memory:",
        signupInviteCode: signUp,
      });
      app.use(express.static("dist"));
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const addr = server.address();
      if (!addr || typeof addr === "string")
        throw new Error("test server address missing");
      const origin = "http://127.0.0.1:" + addr.port;
      const host = await browser.newPage({ viewport: { width, height } });
      const guest = await browser.newPage({ viewport: { width, height } });
      const errors: string[] = [];
      for (const p of [host, guest]) {
        p.on("pageerror", (err) => errors.push(err.message));
        await p
          .context()
          .grantPermissions(["clipboard-read", "clipboard-write"], { origin });
      }
      const remember = () =>
        guest.evaluate(() => localStorage.getItem("hanpan.name"));
      const invite = guest.getByRole("textbox", {
        name: "방 코드 또는 초대 링크",
      });
      const sheet = guest.getByRole("dialog", { name: "방 입장" });
      const nickname = sheet.getByLabel("닉네임");
      async function paste(value: string) {
        await guest.evaluate(
          (text) => navigator.clipboard.writeText(text),
          value,
        );
        await invite.focus();
        await guest.keyboard.press("Control+a");
        await guest.keyboard.press("Control+v");
      }
      try {
        expect(
          (
            await host.request.post(origin + "/api/register", {
              headers: { Origin: origin },
              data: {
                username: "pc_invite_host",
                password: "local invite test password",
                inviteCode: signUp,
              },
            })
          ).status(),
        ).toBe(201);
        await host.goto(origin);
        await button(host, "요트 다이스 2–6인").click();
        await memberName(host, "모카");
        await button(host, "방 만들기").click();
        await expect(host.locator(".roomStage")).toHaveAttribute(
          "data-phase",
          "waiting",
        );
        await button(host, "초대 링크 복사").click();
        await expect(host.locator(".shareStatus")).toHaveText(
          "초대 링크를 복사했어요.",
        );
        const validLink = await host.evaluate(() =>
          navigator.clipboard.readText(),
        );
        expect(validLink).toBe(host.url());
        const validCode = new URL(validLink).searchParams.get("room");

        await guest.goto(origin);
        const external: string[] = [];
        guest.on("request", (r) => {
          if (!r.url().startsWith(origin)) external.push(r.url());
        });
        const outside = "https://not-our-table.example/?room=ABCD23";
        await paste(outside);
        await expect(invite).toHaveValue(outside);
        await button(guest, "입장").click();
        await expect(guest.getByRole("alert")).toContainText(
          "이 사이트의 초대 링크",
        );
        await expect(invite).toBeFocused();
        await expect(sheet).toHaveCount(0);
        expect(external).toEqual([]);
        expect(guest.url()).toBe(origin + "/");

        await paste("ZZZZZZ");
        await expect(invite).toHaveValue("ZZZZZZ");
        await button(guest, "입장").click();
        await expect(nickname).toBeFocused();
        await nickname.fill("모카");
        await button(guest, "입장하기").click();
        await expect(sheet).toHaveCount(0);
        await expect(guest.getByRole("alert")).toContainText(
          "방을 찾지 못했어요",
        );
        await expect(invite).toBeFocused();
        await expect(invite).toHaveAttribute("aria-invalid", "true");
        expect(await remember()).toBeNull();
        await guest.screenshot({
          path: info.outputPath("invalid-code-" + width + ".png"),
          timeout: 15_000,
        });

        await paste(validLink);
        await expect(invite).toHaveValue(validCode!);
        await expect(invite).not.toHaveAttribute("aria-invalid", "true");
        await button(guest, "입장").click();
        await expect(sheet.getByRole("alert")).toContainText(
          "이미 사용 중인 닉네임",
        );
        await expect(nickname).toHaveValue("모카");
        await expect(nickname).toBeFocused();
        await expect(nickname).toHaveAttribute("aria-invalid", "true");
        expect(await remember()).toBeNull();

        await nickname.fill("누리");
        await button(guest, "입장하기").click();
        await expect(guest.locator(".roomStage")).toHaveAttribute(
          "data-phase",
          "waiting",
        );
        await expect(guest).toHaveURL(validLink);
        await expect.poll(remember).toBe("누리");
        await expect(button(guest, "게임 시작")).toHaveCount(0);
        await expect(button(guest, "친구")).toHaveCount(0);
        await expect(host.locator(".waitingSeating")).toContainText("누리");
        await guest.reload();
        await expect(guest.locator(".roomStage")).toHaveAttribute(
          "data-phase",
          "waiting",
        );
        await expect(
          guest.locator(".waitingSeating strong").filter({ hasText: "누리" }),
        ).toBeVisible();
        await expect(button(host, "게임 시작")).toBeEnabled();
        await button(host, "게임 시작").click();
        await expect(guest.locator(".roomStage")).toHaveAttribute(
          "data-phase",
          "playing",
        );
        await guest.reload();
        await expect(guest.locator(".roomStage")).toHaveAttribute(
          "data-phase",
          "playing",
        );
        await expect(guest).toHaveURL(validLink);
        expect(errors).toEqual([]);
      } finally {
        await Promise.all([host.close(), guest.close()]);
        await stop();
      }
    },
  );
}
