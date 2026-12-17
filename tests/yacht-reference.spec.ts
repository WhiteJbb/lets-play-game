import { test, expect } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Yacht } from "../server/dice.ts";

test("Yacht live placement awards the 63-point bonus in the score sheet and on both devices", async ({
  browser,
  page: host,
}, info) => {
  const code = randomBytes(32).toString("base64url");
  const launch = start.yacht;
  start.yacht = (names) => {
    const g = new Yacht(names);
    g.sheet[0].splice(0, 5, 3, 6, 9, 12, 15);
    g.dice = [6, 6, 6, 3, 2];
    g.rolls = 1;
    return g;
  };
  const guest = await browser.newPage({
    viewport: { width: 320, height: 735 },
    hasTouch: true,
    isMobile: true,
  });
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: code,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    if (!address || typeof address !== "object") throw Error("fixture server");
    const url = "http://127.0.0.1:" + address.port;
    expect(
      (
        await host.request.post(url + "/api/register", {
          headers: { Origin: url },
          data: {
            username: "yacht_reference",
            password: "score fixture password",
            inviteCode: code,
          },
        })
      ).status(),
    ).toBe(201);
    await host.goto(url);
    await host
      .getByRole("button", { name: "요트 다이스 2–6인", exact: true })
      .click();
    const details = host.getByRole("dialog", { name: "요트 다이스" });
    await details.getByLabel("닉네임").fill("민트");
    await details
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await expect(host.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
    await guest.goto(host.url());
    await guest.getByLabel("닉네임").fill("망고");
    await guest.getByRole("button", { name: "입장하기", exact: true }).tap();
    await host.getByRole("button", { name: "게임 시작", exact: true }).click();
    const sheet = host.locator(".sheet"),
      points = (label: string | RegExp) =>
        sheet.getByRole("row", { name: label }).locator("td").first();
    await expect(points(/^상단 소계/)).toHaveText("45");
    await expect(points(/^상단 보너스/)).toHaveText("0");
    await expect(host.locator(".sheet tfoot button")).toHaveCount(0);
    await expect(sheet.locator("tbody th")).toHaveCount(12);
    await host
      .getByRole("button", { name: "6의 합 18점", exact: true })
      .click();
    await expect(points(/^상단 소계/)).toHaveText("63");
    await expect(points(/^상단 보너스/)).toHaveText("+35");
    await expect(points(/^합계/)).toHaveText("98점");
    await expect(guest.locator(".sheet [data-bonus=true]")).toHaveText("+35");
    await expect(guest.locator(".seatTop")).toContainText("98점");
    expect(
      await guest.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await guest
      .locator(".sheet")
      .screenshot({ path: info.outputPath("yacht-upper-bonus-320.png") });
  } finally {
    start.yacht = launch;
    await guest.close();
    await stop();
  }
});
