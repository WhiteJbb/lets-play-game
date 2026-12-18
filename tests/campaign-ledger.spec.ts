import { test, expect, type Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { NightMarket } from "../server/night-market.ts";
import { JourneyCity } from "../server/journey-city.ts";
import type { Down, Up, Request, Reply } from "../shared/games.ts";
const gpu = process.env.CAMPAIGN_WEBGL === "1";
test.use({
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: gpu
      ? [
          "--enable-webgl",
          "--use-gl=angle",
          "--use-angle=swiftshader",
          "--enable-unsafe-swiftshader",
        ]
      : ["--disable-gpu", "--disable-webgl"],
  },
});
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
for (const game of ["world-trip", "journey"] as const)
  test(`${game}: ledger PC viewport matrix and real room choices (${gpu ? "WebGL" : "fallback"})`, async ({
    page,
    browser,
  }, info) => {
    test.setTimeout(gpu ? 300000 : 180000);
    const prior = start[game];
    start[game] =
      game === "world-trip"
        ? (names) => new NightMarket(names, { die: () => 1 })
        : (names) =>
            new JourneyCity(names, {
              random: (min) => min,
              events: [],
              starter: true,
            });
    const inviteCode = randomBytes(32).toString("base64url");
    const { app, server, stop } = createApp({
      dbPath: ":memory:",
      signupInviteCode: inviteCode,
    });
    app.use(express.static("dist"));
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const addr = server.address();
    if (!addr || typeof addr === "string") throw Error("No test port");
    const origin = `http://127.0.0.1:${addr.port}`;
    const viewer = await browser.newPage({
      viewport: { width: 1152, height: 768 },
    });
    const sockets: Socket<Down, Up>[] = [];
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    viewer.on("pageerror", (e) => errors.push(e.message));
    async function peer(cookie = "") {
      const socket: Socket<Down, Up> = io(origin, {
        forceNew: true,
        extraHeaders: { Cookie: cookie },
      });
      sockets.push(socket);
      await new Promise<void>((resolve, reject) => {
        socket.once("connect", () => resolve());
        socket.once("connect_error", reject);
      });
      const ask = (r: Request) =>
        new Promise<Reply>((resolve) => socket.emit("request", r, resolve));
      return { socket, ask };
    }
    try {
      if (gpu)
        await page.addInitScript(() => {
          // Test harness only: SwiftShader is a software GPU and is intentionally
          // rejected by the production performance-caveat guard on some hosts.
          const get = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function (
            this: HTMLCanvasElement,
            type: string,
            options?: unknown,
          ) {
            return Reflect.apply(get, this, [
              type,
              /webgl/.test(type)
                ? {
                    ...(options as object),
                    failIfMajorPerformanceCaveat: false,
                  }
                : options,
            ]);
          } as typeof get;
        });
      await page.setViewportSize({ width: 1440, height: 900 });
      const registration = await page.request.post(origin + "/api/register", {
        headers: { Origin: origin },
        data: {
          username: "ledger_host",
          password: "local proof only passphrase",
          inviteCode,
        },
      });
      expect(registration.status()).toBe(201);
      const cookie = registration.headers()["set-cookie"].split(";")[0];
      const host = await peer(cookie);
      const seat = await host.ask({ kind: "create", game, name: "동건" });
      expect(seat.error).toBeUndefined();
      let viewerSeat: Reply | undefined;
      for (const name of game === "world-trip"
        ? ["민트", "서연", "준", "윤슬"]
        : ["민트", "서연", "준", "윤슬", "도하"]) {
        const guest = await peer();
        const joined = await guest.ask({
          kind: "join",
          code: seat.code!,
          name,
        });
        expect(joined.error).toBeUndefined();
        if (!viewerSeat) {
          viewerSeat = joined;
          guest.socket.close();
        }
      }
      await page.addInitScript(
        ({ code, token }) =>
          sessionStorage.setItem(
            "hanpan.seat",
            JSON.stringify({ code, token }),
          ),
        { code: seat.code, token: seat.token },
      );
      host.socket.close();
      await page.goto(origin + "?room=" + seat.code);
      await viewer.addInitScript(
        ({ code, token }) =>
          sessionStorage.setItem(
            "hanpan.seat",
            JSON.stringify({ code, token }),
          ),
        { code: seat.code, token: viewerSeat!.token },
      );
      await viewer.goto(origin + "?room=" + seat.code);
      await button(page, "게임 시작").click();
      await expect(
        viewer.locator(game === "journey" ? ".journeyCity" : ".nightWorld"),
      ).toBeVisible();
      const scene = page.locator(
        game === "journey" ? ".journeyCity" : ".nightWorld",
      );
      if (gpu)
        await expect(scene).toHaveAttribute(
          game === "journey" ? "data-renderer" : "data-market-3d",
          "three",
          { timeout: 45000 },
        );
      else
        await expect(scene).toHaveAttribute(
          game === "journey" ? "data-renderer" : "data-market-3d",
          "fallback",
          { timeout: 45000 },
        );
      if (game === "journey") {
        await expect(page.locator(".journeyDecisionModal")).toBeVisible();
        await page.screenshot({
          path: info.outputPath("journey-route-choice.png"),
        });
        await page
          .locator('[data-journey-choice="journeyPath:A"]')
          .press("Enter");
      }
      if (game === "world-trip") {
        await expect(page.locator(".nightCommandTitle")).toHaveText(
          "출발 공항에서 다음 도시로",
        );
        await expect(page.locator(".nightTurnStamp")).not.toContainText(
          "내 차례",
        );
      } else {
        await expect(page.locator(".journeyCommandHeading h2")).toHaveText(
          "다음 정차 지점으로",
        );
      }
      for (const [width, height] of process.env.CAMPAIGN_QUICK === "1"
        ? [[1440, 900]]
        : [
            [1152, 768],
            [1280, 720],
            [1440, 900],
            [1744, 1350],
            [1920, 1080],
            [2560, 1080],
          ]) {
        await page.setViewportSize({ width, height });
        for (const full of [false, true]) {
          if (full) {
            await button(page, "전체 화면").click();
            await expect(page.locator(".roomStage")).toHaveAttribute(
              "data-fullscreen",
              "native",
            );
          }
          await page.waitForTimeout(200);
          const ledger = page.locator(
            game === "journey" ? ".journeyPlayers" : ".nightMarketSidebar",
          );
          await expect(ledger).toBeInViewport({ ratio: 0.99 });
          const metrics = await page.evaluate(() => {
            const q = (s: string) => document.querySelector(s)!;
            const stage = q(
              ".journeyMap, .nightMarketMap",
            ).getBoundingClientRect();
            const controls = q(
              ".journeyActionBar, .nightCommandDock",
            ).getBoundingClientRect();
            const ledger = q(
              ".journeyPlayers, .nightMarketSidebar",
            ).getBoundingClientRect();
            const rows = [
              ...document.querySelectorAll(
                ".journeyPlayers li > button, .nightPlayerRail li > button",
              ),
            ].map((n) => {
              const r = n.getBoundingClientRect();
              return {
                height: r.height,
                bottom: r.bottom,
                hit: n.contains(
                  document.elementFromPoint(
                    r.x + r.width / 2,
                    r.y + r.height / 2,
                  ),
                ),
              };
            });
            const footer = document.querySelector(".journeyPlayerFoot");
            const f = footer?.getBoundingClientRect();
            const focus = document.querySelector<HTMLElement>(
              ".journeySpinnerReady, .nightCenterRoll",
            );
            const r = focus?.getBoundingClientRect();
            return {
              overflow: document.documentElement.scrollWidth - innerWidth,
              bottom: controls.bottom,
              stage: stage.width,
              ledger: ledger.width,
              rows,
              footerBottom: f?.bottom,
              hit:
                !r ||
                focus!.contains(
                  document.elementFromPoint(
                    r.x + r.width / 2,
                    r.y + r.height / 2,
                  ),
                ),
            };
          });
          console.log(
            game,
            width,
            height,
            full ? "native-fullscreen" : "normal",
            metrics,
          );
          await page.screenshot({
            path: info.outputPath(
              `${game}-${width}-${full ? "fullscreen" : "normal"}-${gpu ? "webgl" : "fallback"}.png`,
            ),
            timeout: 45000,
          });
          expect(metrics.overflow).toBeLessThanOrEqual(1);
          expect(metrics.bottom).toBeLessThanOrEqual(height + 1);
          expect(metrics.stage).toBeGreaterThan(
            (full ? width : Math.min(width, 1720)) * 0.65,
          );
          expect(
            metrics.rows.every(
              (r) => r.height >= 44 && r.bottom <= height && r.hit,
            ),
          ).toBe(true);
          expect(metrics.hit).toBe(true);
          if (metrics.footerBottom)
            expect(metrics.footerBottom).toBeLessThanOrEqual(height);
          if (full) {
            await button(page, "전체 화면 종료").click();
            await expect(page.locator(".roomStage")).toHaveAttribute(
              "data-fullscreen",
              "normal",
            );
            await page.waitForTimeout(200);
          }
        }
      }
      await page.setViewportSize({ width: 1280, height: 720 });
      if (game === "world-trip") {
        await button(page, "주사위 굴리기").press("Enter");
        await expect(
          page.getByRole("dialog", { name: "서울 토지 매입" }),
        ).toBeVisible({ timeout: 30000 });
        await page.screenshot({
          path: info.outputPath("world-deed-choice.png"),
          timeout: 45000,
        });
        await page.locator('[data-market-choice="marketBuy"]').click();
        await expect(page.locator("[data-night-cash]")).toHaveText(
          "4,800,000원",
        );
        await expect(
          viewer.locator(".nightPlayerRail li").first(),
        ).toContainText("4,800,000원");
        await button(page, "지갑 펼치기").click();
        await expect(
          page.getByRole("dialog", { name: "내 지갑" }),
        ).toContainText("토지 매입");
        await page.keyboard.press("Escape");
        await expect(button(page, "지갑 펼치기")).toBeFocused();
      } else {
        await button(page, "빠른 진행").click();
        await button(page, "회전판 돌리기").press("Space");
        await expect(page.locator(".journeyCityTable")).not.toHaveAttribute(
          "data-journey-presentation",
        );
        await button(page, "내 카드 0장").click();
        await expect(page.locator(".journeyVault")).toBeVisible();
        await page.keyboard.press("Escape");
      }
      expect(errors).toEqual([]);
    } finally {
      await viewer.close();
      for (const s of sockets) s.close();
      stop();
      server.close();
      start[game] = prior;
    }
  });
