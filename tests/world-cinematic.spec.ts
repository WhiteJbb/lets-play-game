import { test, expect, type Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { io } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { NightMarket, nightChange } from "../server/night-market.ts";
import { start } from "../server/engine.ts";
import type { Snapshot } from "../shared/games.ts";

test.use({
  viewport: { width: 1440, height: 900 },
  reducedMotion: "no-preference",
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args:
      process.env.WORLD_GL === "1"
        ? [
            "--no-sandbox",
            "--disable-dev-shm-usage",
            "--enable-webgl",
            "--use-gl=angle",
            "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader",
          ]
        : [
            "--no-sandbox",
            "--disable-dev-shm-usage",
            "--disable-gpu",
            "--disable-webgl",
          ],
  },
});

type Sample = {
  phase: string;
  tile: string;
  modal: boolean;
  reveal: boolean;
  time: number;
};
async function observe(page: Page, fallback: boolean) {
  await page.addInitScript(
    ({ fallback }) => {
      if (fallback) {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (
          this: HTMLCanvasElement,
          type: string,
          ...args: unknown[]
        ) {
          return /webgl/.test(type)
            ? null
            : Reflect.apply(original, this, [type, ...args]);
        } as typeof original;
      }
      const w = window as unknown as { beats: Sample[] };
      w.beats = [];
      let key = "";
      new MutationObserver(() => {
        const el = document.querySelector<HTMLElement>(".nightWorld");
        if (!el) return;
        const sample = {
          phase: el.dataset.worldMotion ?? "",
          tile: el.dataset.worldStep ?? "",
          modal: !!document.querySelector("dialog[open]"),
          reveal: !!document.querySelector("[data-world-roll-reveal]"),
          time: performance.now(),
        };
        const next = JSON.stringify({ ...sample, time: 0 });
        if (next !== key) {
          w.beats.push(sample);
          key = next;
        }
      }).observe(document, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["data-world-motion", "data-world-step", "open"],
      });
    },
    { fallback },
  );
}
for (const scenario of [
  "fallback-roll",
  "webgl-roll",
  "ticket-0",
  "ticket--1",
  "ticket-1",
  "reduced-ticket",
  "ticket-rejoin",
  "final-roll",
] as const) {
  test(`World Trip cinematic live room ${scenario}`, async ({
    page,
    browser,
  }, info) => {
    test.skip(
      scenario === "webgl-roll" && process.env.WORLD_GL !== "1",
      "Opt-in native WebGL proof on a GPU-capable runner",
    );
    test.setTimeout(150000);
    const transfer = scenario.includes("ticket");
    const final = scenario === "final-roll";
    const fallback = scenario !== "webgl-roll";
    const reduced = scenario === "reduced-ticket";
    const prior = start["world-trip"];
    let game: NightMarket;
    start["world-trip"] = (names) => {
      game = new NightMarket(names, {
        die: () => (transfer ? 2 : final ? 1 : 6),
      });
      game.positions[0] = transfer || final ? 0 : 28;
      if (final) {
        game.wallets[0] = 0;
        game.bills[0] = nightChange(0);
        game.titles[2] = { owner: 1, level: 3 };
      }
      game.transfers[0] = transfer;
      return game;
    };
    const inviteCode = randomBytes(30).toString("base64url");
    const { app, server, stop } = createApp({
      dbPath: ":memory:",
      signupInviteCode: inviteCode,
    });
    app.use(express.static("dist"));
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw Error("fixture");
    const origin = `http://127.0.0.1:${address.port}`;
    const guestPage = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      reducedMotion: "no-preference",
    });
    const sockets: ReturnType<typeof io>[] = [];
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    guestPage.on("pageerror", (e) => errors.push(e.message));
    try {
      await observe(page, fallback);
      await observe(guestPage, true);
      if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
      const response = await page.request.post(origin + "/api/register", {
        headers: { Origin: origin },
        data: {
          username: "worldcinema",
          password: "local only fixture password",
          inviteCode,
        },
      });
      expect(response.status()).toBe(201);
      expect(
        (
          await page.request.post(origin + "/api/account/nickname", {
            headers: { Origin: origin },
            data: { displayName: "보라" },
          })
        ).status(),
      ).toBe(200);
      const Cookie = (await page.context().cookies(origin))
        .map((c) => `${c.name}=${c.value}`)
        .join("; ");
      const host = io(origin, {
        transports: ["websocket"],
        extraHeaders: { Origin: origin, Cookie },
      });
      sockets.push(host);
      const guest = io(origin, {
        transports: ["websocket"],
        extraHeaders: { Origin: origin },
      });
      sockets.push(guest);
      let state: Snapshot;
      host.on("state", (s) => {
        state = s;
      });
      const seat = await host.timeout(6000).emitWithAck("request", {
        kind: "create",
        game: "world-trip",
        name: "보라",
      });
      const peer = await guest.timeout(6000).emitWithAck("request", {
        kind: "join",
        code: seat.code,
        name: "노을",
      });
      await expect.poll(() => state?.players.length).toBe(2);
      expect(
        (
          await host
            .timeout(6000)
            .emitWithAck("request", { kind: "start", rev: state!.rev })
        ).error,
      ).toBeUndefined();
      for (const [p, token] of [
        [page, seat.token],
        [guestPage, peer.token],
      ] as const) {
        await p.addInitScript(
          ({ code, token }) => {
            sessionStorage.setItem(
              "hanpan.seat",
              JSON.stringify({ code, token }),
            );
          },
          { code: seat.code, token },
        );
        await p.goto(origin + "/?room=" + seat.code);
      }
      host.disconnect();
      guest.disconnect();
      const world = page.locator(".nightWorld");
      await expect(world).toHaveAttribute(
        "data-market-3d",
        fallback ? "fallback" : "three",
        { timeout: 45000 },
      );
      // Both actual seats must have received the baseline before the first roll.
      // Otherwise a slow second page correctly treats the result as a reconnect.
      await expect(guestPage.locator(".nightWorld")).toHaveAttribute(
        "data-market-3d",
        fallback ? "fallback" : "three",
        { timeout: 45000 },
      );
      await expect(guestPage.locator(".nightWorld")).toHaveAttribute(
        "data-world-motion",
        "ready",
      );
      if (!fallback)
        await expect(world.locator("canvas")).toHaveAttribute(
          "data-night-render-ready",
          "true",
        );
      if (scenario === "ticket-1") {
        await page.setViewportSize({ width: 1920, height: 1080 });
        await page
          .getByRole("button", { name: "전체 화면", exact: true })
          .click();
        await expect(page.locator(".roomStage")).toHaveAttribute(
          "data-fullscreen",
          "native",
        );
      }
      await page
        .getByRole("button", { name: "주사위 굴리기", exact: true })
        .click();
      await expect(page.locator("[data-world-roll-reveal]")).toBeVisible();
      await expect(world).toHaveAttribute("data-world-motion", "windup", {
        timeout: 10000,
      });
      await expect(world).toHaveAttribute(
        "data-world-step",
        transfer || final ? "0" : "28",
      );
      if (!fallback) {
        await expect(
          page.locator('[data-world-dice-display="native"]'),
        ).toBeVisible();
        await expect(
          page.locator('[data-world-dice-display="fallback"]'),
        ).toHaveCount(0);
        await expect(world.locator("canvas")).toHaveAttribute(
          "data-settled-die-one",
          "6",
        );
        await expect(world.locator("canvas")).toHaveAttribute(
          "data-settled-die-two",
          "6",
        );
        await expect(page.locator(".nightWorldNativeRoll")).toHaveAttribute(
          "aria-label",
          "주사위 6와 6, 합계 12칸",
        );
      }
      await page.screenshot({
        path: info.outputPath(`${scenario}-result.png`),
      });
      await expect(page.locator("dialog[open]")).toHaveCount(0);
      let priorSamples: Sample[] = [];
      if (transfer) {
        const choice = page.locator("[data-world-transfer-dialog]");
        await expect(choice).toBeVisible({ timeout: 15000 });
        await expect(guestPage.locator(".nightTransferWaiting")).toBeVisible();
        await expect(choice.getByRole("button")).toHaveCount(3);
        const ticket = page.locator("dialog.nightBoardCard");
        expect(
          await ticket.evaluate(
            (d) => getComputedStyle(d, "::backdrop").backgroundColor,
          ),
        ).toBe("rgba(0, 0, 0, 0)");
        expect(
          await ticket.evaluate(
            (d) => getComputedStyle(d, "::backdrop").backdropFilter,
          ),
        ).toBe("none");
        await page.keyboard.press("Shift+Tab");
        expect(
          await ticket.evaluate((d) => d.contains(document.activeElement)),
        ).toBe(true);
        await page.screenshot({
          path: info.outputPath(`${scenario}-choice.png`),
        });
        await page.keyboard.press("Escape");
        await expect(choice).toBeVisible();
        if (scenario === "ticket-rejoin") {
          priorSamples = await page.evaluate(
            () => (window as unknown as { beats: Sample[] }).beats,
          );
          await page.reload();
          await expect(choice).toBeVisible();
          await expect(page.locator("[data-world-roll-reveal]")).toHaveCount(0);
          expect(game!.positions[0]).toBe(0);
        }
        const delta =
          reduced || scenario === "ticket-rejoin"
            ? 0
            : Number(scenario.slice("ticket-".length));
        await choice
          .locator(`[data-market-choice="marketAdjust:${delta}"]`)
          .click();
        await expect(choice).toHaveCount(0);
        await expect.poll(() => game!.positions[0]).toBe(4 + delta);
        expect(game!.transfers[0]).toBe(delta === 0);
      } else {
        await expect.poll(() => game!.positions[0]).toBe(final ? 2 : 8);
        expect(
          game!
            .view(0)
            .nightMarket!.history.filter((h) => h.kind === "airport"),
        ).toHaveLength(final ? 0 : 1);
      }
      await expect(world).toHaveAttribute("data-world-motion", "ready", {
        timeout: 30000,
      });
      await expect(guestPage.locator(".nightWorld")).toHaveAttribute(
        "data-world-motion",
        "ready",
        { timeout: 30000 },
      );
      const samples = [
        ...priorSamples,
        ...(await page.evaluate(
          () => (window as unknown as { beats: Sample[] }).beats,
        )),
      ];
      const firstWindup = samples.find((s) => s.phase === "windup")!;
      const afterResult = samples.find(
        (s) => s.time > firstWindup.time && s.phase !== "windup",
      )!;
      expect(afterResult.time - firstWindup.time).toBeGreaterThan(1200);
      const travels = samples.filter((s) => s.phase === "travel");
      if (reduced) expect(travels).toHaveLength(0);
      else {
        expect(travels.length).toBeGreaterThanOrEqual(2);
        expect(travels.every((s) => !s.modal && !s.reveal)).toBe(true);
        const expected = transfer
          ? Array.from({ length: game!.positions[0] }, (_, n) => String(n))
          : final
            ? ["0", "1"]
            : [28, 29, 30, 31, 0, 1, 2, 3, 4, 5, 6, 7].map(String);
        expect([...new Set(travels.map((s) => s.tile))]).toEqual(expected);
      }
      const observers = await guestPage.evaluate(
        () => (window as unknown as { beats: Sample[] }).beats,
      );
      expect(observers.some((s) => s.phase === "travel")).toBe(true);
      await info.attach("ordered-presentation.json", {
        body: JSON.stringify({ samples, observers }, null, 2),
        contentType: "application/json",
      });
      if (scenario === "ticket-rejoin") {
        await page.locator('dialog [data-market-choice="marketSkip"]').click();
        await guestPage
          .getByRole("button", { name: "주사위 굴리기", exact: true })
          .click();
        await expect(page.locator(".nightWorldTraveler")).toContainText("노을");
        await expect(world).toHaveAttribute("data-world-motion", "travel", {
          timeout: 10000,
        });
        await page
          .getByRole("button", { name: "연출 건너뛰기", exact: true })
          .click();
        await expect(world).toHaveAttribute("data-world-motion", "ready");
        await expect(guestPage.locator(".nightWorld")).toHaveAttribute(
          "data-world-motion",
          "ready",
          { timeout: 15000 },
        );
      }
      if (final) {
        expect(game!.result).toBeTruthy();
        await expect(page.locator("dialog.outcomeDialog")).toBeVisible();
      }
      await page.reload();
      await expect(world).toHaveAttribute("data-world-motion", "ready");
      expect(await page.locator("[data-world-roll-reveal]").count()).toBe(0);
      if (game!.view(0).nightMarket!.phase === "transfer")
        await expect(
          page.locator("[data-world-transfer-dialog]"),
        ).toBeVisible();
      expect(errors).toEqual([]);
    } finally {
      sockets.forEach((s) => s.disconnect());
      await guestPage.close();
      start["world-trip"] = prior;
      server.closeAllConnections();
      await stop();
    }
  });
}
