import { test, expect, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import express from "express";
import { createApp } from "../server/app.ts";

test("PC: the same account can return by room code in a fresh tab without an old nickname or token", async ({
  browser,
}) => {
  const signupInviteCode = randomBytes(24).toString("hex");
  const app = createApp({ dbPath: ":memory:", signupInviteCode });
  app.app.use(express.static("dist"));
  app.server.listen(0, "127.0.0.1");
  await once(app.server, "listening");
  const addr = app.server.address();
  if (!addr || typeof addr === "string") throw new Error("Missing local port");
  const url = "http://127.0.0.1:" + addr.port;
  const contexts = await Promise.all(
    [0, 1].map(() =>
      browser.newContext({ viewport: { width: 1440, height: 900 } }),
    ),
  );
  const button = (p: Page, name: string) =>
    p.getByRole("button", { name, exact: true });
  const errors: string[] = [];
  contexts.forEach((c) =>
    c.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message))),
  );
  const phase = (p: Page, value: string) =>
    expect(p.locator(".roomStage")).toHaveAttribute("data-phase", value);
  try {
    for (const [i, c] of contexts.entries()) {
      c.setDefaultTimeout(20_000);
      const response = await fetch(url + "/api/register", {
        method: "POST",
        headers: { Origin: url, "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "tab_test_" + i,
          password: "local fixture passphrase",
          inviteCode: signupInviteCode,
        }),
      });
      expect(response.status).toBe(201);
      const [name, value] = response.headers
        .get("set-cookie")!
        .split(";", 1)[0]
        .split("=", 2);
      await c.addCookies([
        { name, value, url, httpOnly: true, sameSite: "Strict" },
      ]);
    }
    const [host, peer] = await Promise.all(contexts.map((c) => c.newPage()));
    await host.bringToFront();
    await host.goto(url, { waitUntil: "domcontentloaded" });
    expect(
      await host.evaluate(
        async () =>
          (await (await fetch("/api/account")).json()).profile?.username,
      ),
    ).toBe("tab_test_0");
    await button(host, "오목 2인").click();
    await host.getByRole("dialog").getByLabel("닉네임").fill("겨울");
    await button(host, "방 만들기").click();
    await phase(host, "waiting");
    await expect(host).toHaveURL(/\?room=[A-Z2-9]{6}$/);
    const invite = host.url(),
      code = new URL(invite).searchParams.get("room")!;
    await peer.bringToFront();
    await peer.goto(url, { waitUntil: "domcontentloaded" });
    await peer
      .getByRole("textbox", { name: "방 코드 또는 초대 링크" })
      .fill(code);
    await button(peer, "입장").click();
    await peer.getByRole("dialog").getByLabel("닉네임").fill("여름");
    await button(peer, "입장하기").click();
    await phase(peer, "waiting");
    await button(host, "게임 시작").click();
    await phase(peer, "playing");
    const previous = await peer.evaluate(() =>
      JSON.parse(sessionStorage.getItem("hanpan.seat")!),
    );
    const fresh = await contexts[1].newPage();
    await fresh.bringToFront();
    await fresh.goto(url, { waitUntil: "domcontentloaded" });
    expect(
      await fresh.evaluate(() => sessionStorage.getItem("hanpan.seat")),
    ).toBeNull();
    const codeField = fresh.getByRole("textbox", {
      name: "방 코드 또는 초대 링크",
    });
    await codeField.fill(code);
    await button(fresh, "입장").click();
    await expect(fresh.getByRole("alert")).toContainText("다른 탭");
    await phase(peer, "playing");
    await peer.close();
    await host.bringToFront();
    await expect(
      host.getByText("연결이 끊긴 자리는", { exact: false }),
    ).toBeVisible();
    await fresh.bringToFront();
    await fresh.evaluate(() => localStorage.removeItem("hanpan.name"));
    await fresh.reload();
    await codeField.fill(code);
    await button(fresh, "입장").click();
    await phase(fresh, "playing");
    await expect(fresh).toHaveURL(invite);
    expect(
      await fresh.evaluate(() => localStorage.getItem("hanpan.name")),
    ).toBe("여름");
    const renewed = await fresh.evaluate(() =>
      JSON.parse(sessionStorage.getItem("hanpan.seat")!),
    );
    expect(renewed.code).toBe(previous.code);
    expect(renewed.token).not.toBe(previous.token);
    await phase(host, "playing");
    await expect(
      host.getByText("연결이 끊긴 자리는", { exact: false }),
    ).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
    await app.stop();
  }
});
