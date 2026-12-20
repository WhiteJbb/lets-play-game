import { test, expect } from "@playwright/test";
import express from "express";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Yut } from "../server/yut.ts";

for (const active of [true, false])
  test(`Yut backdo ${active ? "stack/capture/bonus/reconnect" : "empty-board skip"} in a real two-seat PC room`, async ({
    browser,
  }, info) => {
    test.setTimeout(120_000);
    const original = start.yut;
    start.yut = (names) => {
      const g = new Yut(names);
      if (active) {
        g.positions = [
          [23, 23, 0, 0],
          [22, 22, 15, 0],
        ];
        g.trails[0][0] = [0, 1, 2, 3, 4, 5, 21, 22, 23];
        g.trails[0][1] = [...g.trails[0][0]];
      }
      g.throwSticks([0, 0, 0, 1]);
      const actual = g.throwSticks.bind(g);
      let n = 0;
      g.throwSticks = () => actual(n++ === 0 ? [1, 1, 1, 1] : [1, 0, 0, 0]);
      return g;
    };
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
    const origin = `http://127.0.0.1:${addr.port}`;
    const host = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      reducedMotion: "reduce",
    });
    const peer = await browser.newPage({
      viewport: { width: 1920, height: 1080 },
      reducedMotion: "reduce",
    });
    try {
      const reg = await host.request.post(origin + "/api/register", {
        headers: { Origin: origin },
        data: {
          username: "yutback_host",
          password: "test only yutback password",
          inviteCode,
        },
      });
      expect(reg.status()).toBe(201);
      await host.goto(origin);
      await host
        .getByRole("button", { name: "윷놀이 2인 / 4인", exact: true })
        .click();
      await host
        .getByRole("button", { name: "방 만들기", exact: true })
        .click();
      await expect(
        host.locator(".roomStage[data-phase=waiting]"),
      ).toBeVisible();
      await peer.goto(host.url());
      await peer.getByRole("dialog").getByLabel("닉네임").fill("홍팀");
      await peer.getByRole("button", { name: "입장하기", exact: true }).click();
      await host
        .getByRole("button", { name: "게임 시작", exact: true })
        .click();
      await expect(host.locator(".throwStation strong")).toHaveText(
        "빽도 · 뒤로 1칸",
      );
      await expect(host.locator("[data-backdo-stick]")).toHaveCount(1);
      if (!active) {
        const skip = host.getByRole("button", {
          name: "움직일 말 없음 · 빽도 넘기기",
          exact: true,
        });
        await expect(skip).toBeInViewport({ ratio: 1 });
        await skip.click();
        await expect(
          peer.getByRole("button", { name: "동작 없이 던지기", exact: true }),
        ).toBeVisible();
        await expect(host.locator(".yutNode:not(:disabled)")).toHaveCount(0);
      } else {
        const pawn = (n: number) =>
          host.locator(`[data-motion-square=yut${n}]`);
        for (const [width, height] of [
          [1280, 720],
          [1920, 1080],
        ]) {
          await host.setViewportSize({ width, height });
          for (const full of [false, true]) {
            if (full)
              await host
                .getByRole("button", { name: "전체 화면", exact: true })
                .click();
            await pawn(23).click();
            await expect(pawn(22)).toBeEnabled();
            const reverse = host.getByRole("button", {
              name: "빽도 · 이동 · 뒤로 1칸",
              exact: true,
            });
            await expect(reverse).toBeInViewport({ ratio: 1 });
            await expect(host.locator(".yutRouteInk")).toHaveCount(1);
            await host.screenshot({
              path: info.outputPath(
                `yut-backdo-${width}-${full ? "full" : "normal"}.png`,
              ),
            });
            await pawn(23).click();
            if (full)
              await host
                .getByRole("button", { name: "전체 화면 종료", exact: true })
                .click();
          }
        }
        await pawn(23).click();
        await pawn(22).click();
        await expect(pawn(22).locator(".yutStackCount")).toHaveText("2");
        await expect(
          peer.locator("[data-motion-square=yut22] .yutStackCount"),
        ).toHaveText("2");
        await host.reload();
        const toss = host.getByRole("button", {
          name: "동작 없이 던지기",
          exact: true,
        });
        await expect(toss).toBeVisible();
        await toss.click(); // yut itself earns one
        await expect(host.locator(".throwStation strong")).toHaveText(
          "윷 · 4칸",
        );
        await toss.click(); // do ends roll stage, bank yut+do
        await expect(host.locator(".throwStation strong")).toHaveText(
          "도 · 1칸",
        );
        await pawn(22).click();
        await pawn(15).click(); // yut captures a second stack
        await expect(toss).toBeVisible(); // separate additional capture throw
        await expect(host.locator(".earned")).toContainText("");
        await toss.click();
        await expect(toss).toHaveCount(0);
        await expect(host.locator(".earned")).toContainText("도 1칸 ×2");
      }
    } finally {
      await host.close();
      await peer.close();
      await stop();
      start.yut = original;
    }
  });
