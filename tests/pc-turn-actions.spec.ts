import { memberName } from "./fixtures/nickname.ts";
import { expect, test, type Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { createApp } from "../server/app.ts";

const action = (p: Page, name: string | RegExp) =>
  p.getByRole("button", { name, exact: typeof name === "string" });

for (const [width, height] of [
  [1280, 720],
  [1440, 900],
] as const) {
  test(`normal desktop ${width}×${height}: waiting room identity aligns with its table`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height });
    const invite = randomBytes(32).toString("base64url");
    const { app, server, stop } = createApp({
      dbPath: ":memory:",
      signupInviteCode: invite,
    });
    app.use(express.static("dist"));
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const address = server.address();
      if (!address || typeof address === "string")
        throw Error("fixture server");
      const url = "http://127.0.0.1:" + address.port;
      expect(
        (
          await page.request.post(url + "/api/register", {
            headers: { Origin: url },
            data: {
              username: "pc_turn_host",
              password: "desktop turn fixture password",
              inviteCode: invite,
            },
          })
        ).status(),
      ).toBe(201);
      await page.goto(url);
      await action(page, "요트 다이스 2–6인").click();
      const form = page.getByRole("dialog", { name: "요트 다이스" });
      await memberName(page, "민트");
      await form
        .getByRole("button", { name: "방 만들기", exact: true })
        .click();
      await expect(page.locator(".roomStage")).toHaveAttribute(
        "data-phase",
        "waiting",
      );
      const header = await page.locator(".roomTitle").boundingBox(),
        desk = await page.locator(".waitingRoundTable").boundingBox();
      const identity = await page
        .locator(".waitingTableHeading h1")
        .boundingBox();
      expect(header && desk && identity).toBeTruthy();
      expect(Math.abs(header!.x - desk!.x)).toBeLessThanOrEqual(2);
      expect(identity!.x - header!.x).toBeGreaterThanOrEqual(16);
      expect(identity!.x).toBeGreaterThan(desk!.x);
      await page.screenshot({ path: info.outputPath(`waiting-${width}.png`) });
      await expect(page).toHaveURL(/[?&]room=[A-Z2-9]{6}/);
    } finally {
      await stop();
    }
  });
}
