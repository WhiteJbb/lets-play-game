import { campaignDialogMatrix } from "./campaign-dialog-layout.ts";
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
  id: string;
  flight: string;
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
          id: el.dataset.worldMotionId ?? "",
          flight:
            document.querySelector<HTMLElement>("[data-world-flight-progress]")
              ?.dataset.worldFlightProgress ?? "",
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
        attributeFilter: [
          "data-world-motion",
          "data-world-step",
          "data-world-flight-progress",
          "open",
        ],
      });
    },
    { fallback },
  );
}
for (const scenario of [
  "takeover",
  "takeover-poor",
  "purchase",
  "gallery-flight",
  "cruise",
  "rapid-cruise",
  "card",
  "ticket-earned",
  "ticket-overflow",
  "card-debt",
  "card-bankrupt",
] as const) {
  test(`World city experience ${scenario}`, async ({ page, browser }, info) => {
    test.setTimeout(180000);
    const prior = start["world-trip"];
    let game: NightMarket;
    const rewardCase = [
      "card",
      "ticket-earned",
      "ticket-overflow",
      "card-debt",
      "card-bankrupt",
    ].includes(scenario);
    start["world-trip"] = (names) => {
      game = new NightMarket(names, {
        die: () => 1,
        shuffleCards: (cards) => {
          const index =
            scenario === "card-debt" || scenario === "card-bankrupt" ? 1 : 0;
          return [cards[index], ...cards.filter((_, i) => i !== index)];
        },
      });
      if (scenario.startsWith("takeover")) {
        game.titles[2] = { owner: 1, level: 3 };
        game.wallets[0] = scenario === "takeover" ? 10000000 : 1500000;
      }
      if (scenario === "gallery-flight") {
        game.round = 3;
        [2, 3, 4, 5].forEach(
          (id, i) =>
            (game.titles[id] = { owner: 0, level: (i % 3) as 0 | 1 | 2 }),
        );
      }
      if (scenario === "cruise" || scenario === "rapid-cruise")
        game.positions[0] = 14;
      if (
        scenario === "card" ||
        scenario === "card-debt" ||
        scenario === "card-bankrupt"
      )
        game.positions[0] = 10;
      if (scenario === "ticket-earned" || scenario === "ticket-overflow")
        game.positions[0] = 20;
      if (scenario === "ticket-overflow") game.transfers[0] = true;
      if (scenario === "card-debt") {
        game.wallets[0] = 0;
        game.titles[2] = { owner: 0, level: 0 };
      }
      if (scenario === "card-bankrupt") game.wallets[0] = 60000;
      game.bills[0] = nightChange(game.wallets[0]);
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
      // Keep gameplay time real by default. Only pause the short-lived receipt
      // while collecting its six layout samples, then resume the actual flow.
      if (rewardCase)
        for (const p of [page, guestPage]) await p.clock.install();
      await observe(page, true);
      await observe(guestPage, true);

      const response = await page.request.post(origin + "/api/register", {
        headers: { Origin: origin },
        data: {
          username: "worldnewtest",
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
      await expect(world).toHaveAttribute("data-market-3d", "fallback", {
        timeout: 30000,
      });
      await expect(guestPage.locator(".nightWorld")).toHaveAttribute(
        "data-market-3d",
        "fallback",
        { timeout: 30000 },
      );
      await expect(guestPage.locator(".nightWorld")).toHaveAttribute(
        "data-world-motion",
        "ready",
      );
      const tile = page.locator('[data-market-world-tile="2"]');
      const roll = page.getByRole("button", {
        name: "주사위 굴리기",
        exact: true,
      });
      if (scenario === "rapid-cruise") {
        await page
          .getByRole("button", { name: "빠른 진행", exact: true })
          .click();
        await roll.click();
        await page
          .locator('.nightCenterCruise [data-market-choice="marketCruise:3"]')
          .click();
        await expect.poll(() => game!.positions[0]).toBe(19);
        await expect(guestPage.locator(".nightWorld")).toHaveAttribute(
          "data-world-motion",
          "dice",
        );
        await expect(
          guestPage.locator(
            '[data-market-world-tile="14"] [data-pawn-seat="0"]',
          ),
        ).toBeVisible();
        await expect(guestPage.locator("[data-world-reward]")).toBeVisible({
          timeout: 18000,
        });
        const records = await guestPage.evaluate(
          () => (window as unknown as { beats: Sample[] }).beats,
        );
        const ids = game!
          .view(0)
          .nightMarket!.movements!.map((m) => String(m.id));
        expect(ids).toHaveLength(2);
        expect([
          ...new Set(
            records
              .filter((b) => b.id === ids[0] && b.phase === "travel")
              .map((b) => Number(b.tile)),
          ),
        ]).toEqual([14, 15]);
        expect([
          ...new Set(
            records
              .filter((b) => b.id === ids[1] && b.phase === "travel")
              .map((b) => Number(b.tile)),
          ),
        ]).toEqual([16, 17, 18]);
        expect(
          records.filter((b) => b.phase === "travel").every((b) => !b.modal),
        ).toBe(true);
        await guestPage.screenshot({
          path: info.outputPath("queued-card-720p.png"),
        });
        await guestPage.locator("[data-world-reward-close]").click();
        await page
          .getByRole("button", { name: "빠른 진행", exact: true })
          .click();
        await guestPage
          .getByRole("button", { name: "주사위 굴리기", exact: true })
          .click();
        await expect(world).toHaveAttribute("data-world-motion", "windup");
        await expect(
          page.locator('[data-market-world-tile="0"] [data-pawn-seat="1"]'),
        ).toBeVisible();
        await expect(world).toHaveAttribute("data-world-motion", "ready", {
          timeout: 15000,
        });
        await expect(guestPage.locator('[data-city-deed="2"]')).toBeVisible();
      } else if (scenario === "gallery-flight") {
        const flight = page.locator(".nightCenterFlight");
        await expect(flight).toBeVisible();
        expect(await page.locator('[data-action="marketFlight"]').count()).toBe(
          1,
        );
        const r = await roll.boundingBox(),
          f = await flight.boundingBox();
        expect(f!.y).toBeGreaterThan(r!.y + r!.height);
        await page.locator("[data-market-deeds]").click();
        await expect(page.locator(".nightDeedCollectible")).toHaveCount(4);
        const gallery = page.locator(".nightDeedGallery");
        const cards = await gallery.locator("button").evaluateAll((nodes) =>
          nodes.map((n) => {
            const b = n.getBoundingClientRect();
            return { x: b.x, y: b.y, w: b.width };
          }),
        );
        expect(new Set(cards.map((c) => c.y)).size).toBe(1);
        expect(cards[0].w).toBeGreaterThan(210);
        expect(
          await page
            .locator("dialog[open]")
            .evaluate((d) => d.scrollWidth <= d.clientWidth),
        ).toBe(true);
        await expect(page.locator(".nightDeedCollectible img")).toHaveCount(4);
        await page.screenshot({ path: info.outputPath("deed-gallery.png") });
        await page.locator(".nightDeedCollectible").first().click();
        await expect(page.locator('[data-city-deed="2"]')).toBeVisible();
        await page.getByRole("button", { name: "닫기", exact: true }).click();
        await page
          .getByRole("button", { name: "전체 화면", exact: true })
          .click();
        await expect(page.locator(".roomStage")).toHaveAttribute(
          "data-fullscreen",
          "native",
        );
        await flight.getByRole("combobox", { name: "도착할 내 도시" }).click();
        await expect(page.getByRole("option")).toHaveCount(4);
        await page.screenshot({ path: info.outputPath("center-flight.png") });
        await page.getByRole("option").filter({ hasText: "홍콩" }).click();
        expect(game!.positions[0]).toBe(0); // exploring does not commit
        await flight.getByRole("button", { name: "전용기 출발" }).click();
        await expect.poll(() => game!.positions[0]).toBe(4);
        await expect(world).toHaveAttribute("data-world-motion", "ready", {
          timeout: 15000,
        });
        await expect(page.locator('[data-city-deed="4"]')).toBeVisible();
        const flightSamples = await page.evaluate(() =>
          (window as unknown as { beats: Sample[] }).beats
            .map((b) => b.flight)
            .filter(Boolean)
            .map(Number),
        );
        expect(new Set(flightSamples).size).toBeGreaterThan(8);
        expect(flightSamples[0]).toBeLessThan(0.15);
        expect(flightSamples.at(-1)).toBeGreaterThan(0.8);
        expect(
          game!.view(0).nightMarket!.history.some((h) => h.kind === "airport"),
        ).toBe(false);
      } else {
        if (scenario === "ticket-overflow") {
          await page.setViewportSize({ width: 1280, height: 720 });
          await page
            .getByRole("button", { name: "전체 화면", exact: true })
            .click();
          await expect(page.locator(".roomStage")).toHaveAttribute(
            "data-fullscreen",
            "native",
          );
        }
        await roll.click();
        await expect(world).toHaveAttribute("data-world-motion", "windup", {
          timeout: 10000,
        });
        await expect(
          page.locator('[data-world-dice-display="fallback"]'),
        ).toBeVisible();
        await expect(page.locator("dialog[open]")).toHaveCount(0);
        if (scenario === "ticket-overflow") {
          const choice = page.locator("dialog.nightBoardCard-ticket[open]");
          await expect(choice).toBeVisible();
          await expect(choice.locator(".nightTransferDestination")).toHaveCount(
            3,
          );
          // Native fullscreen windows cannot be resized by Chromium. Test their
          // actual viewport, then leave fullscreen for the normal-window matrix.
          const full = await choice.evaluate((node) => {
            const r = node.getBoundingClientRect();
            return {
              fits:
                r.x >= 0 &&
                r.y >= 0 &&
                r.right <= innerWidth &&
                r.bottom <= innerHeight,
              buttons: [...node.querySelectorAll("button")].map((button) => {
                const b = button.getBoundingClientRect();
                return (
                  b.height >= 44 &&
                  button.contains(
                    document.elementFromPoint(
                      b.x + b.width / 2,
                      b.y + b.height / 2,
                    ),
                  )
                );
              }),
            };
          });
          expect(full.fits).toBe(true);
          expect(full.buttons.every(Boolean)).toBe(true);
          await page.screenshot({
            path: info.outputPath("ticket-choice-fullscreen-1280.png"),
          });
          await page.evaluate(() => document.exitFullscreen());
          await expect(page.locator(".roomStage")).toHaveAttribute(
            "data-fullscreen",
            "normal",
          );
          await campaignDialogMatrix(page, choice, info, "ticket-choice");
          expect(game!.positions[0]).toBe(20); // looking never moves the pawn
          for (const [width, height] of [
            [1280, 720],
            [1920, 1080],
          ]) {
            await page.setViewportSize({ width, height });
            await page.waitForTimeout(100);
            const sizes = await choice.evaluate((node) => {
              const scale =
                node.getBoundingClientRect().width /
                (node as HTMLElement).offsetWidth;
              return [
                ...node.querySelectorAll(
                  ".nightTransferDestination b, .nightTransferDestination > span",
                ),
              ].map(
                (part) => parseFloat(getComputedStyle(part).fontSize) * scale,
              );
            });
            expect(sizes.every((size) => size >= 12)).toBe(true);
          }
          await page
            .locator(
              '[data-world-transfer-dialog] [data-market-choice="marketAdjust:0"]',
            )
            .click();
        }
        await expect(world).toHaveAttribute("data-world-motion", "ready", {
          timeout: 20000,
        });
        if (scenario.startsWith("takeover")) {
          const modal = page.locator("[data-world-takeover-dialog]");
          await expect(modal).toBeVisible();
          await expect(modal).toContainText("통행료 1,440,000원 지불 완료");
          await expect(modal).toContainText("5,550,000원");
          await expect(
            guestPage.locator("[data-world-takeover-dialog]"),
          ).toHaveCount(0);
          await expect(tile).toContainText("02 소유");
          await campaignDialogMatrix(
            page,
            page.locator("dialog[open]"),
            info,
            scenario,
          );
          await page.screenshot({ path: info.outputPath(scenario + ".png") });
          const previous = game!.wallets[1];
          if (scenario === "takeover") {
            await modal
              .locator('[data-market-choice="marketTakeover"]')
              .dblclick();
            await expect.poll(() => game!.titles[2]?.owner).toBe(0);
            expect(game!.wallets).toEqual([3010000, previous + 5550000]);
            expect(
              game!.history.filter((h) => h.kind === "takeover"),
            ).toHaveLength(1);
            await expect(tile).toContainText("01 소유");
            await expect(
              guestPage.locator('[data-market-world-tile="2"]'),
            ).toContainText("01 소유");
          } else {
            await expect(
              modal.locator('[data-market-choice="marketTakeover"]'),
            ).toBeDisabled();
            await modal.locator('[data-market-choice="marketSkip"]').click();
            expect(game!.titles[2]?.owner).toBe(1);
            expect(game!.wallets[1]).toBe(previous);
          }
        } else if (scenario === "purchase") {
          await expect(page.locator('[data-city-deed="2"]')).toBeVisible();
          await page.locator('dialog [data-market-choice="marketBuy"]').click();
          await expect.poll(() => game!.titles[2]?.owner).toBe(0);
          await expect(tile).toContainText("01 소유");
          expect(
            await tile.evaluate((e) => getComputedStyle(e).borderTopWidth),
          ).toBe("3px");
          await page.screenshot({
            path: info.outputPath("purchase-border.png"),
          });
        } else if (scenario === "cruise") {
          const cruise = page.locator(".nightCenterCruise");
          await expect(cruise).toBeVisible();
          await expect(cruise.getByRole("button")).toHaveCount(2);
          expect(
            (await cruise.locator('[data-special-art="cruise"]').boundingBox())!
              .width,
          ).toBeGreaterThanOrEqual(116);
          await page.screenshot({ path: info.outputPath("cruise-bank.png") });
          await cruise.locator('[data-market-choice="marketCruise:3"]').click();
          await expect.poll(() => game!.positions[0]).toBe(19);
          await expect(world).toHaveAttribute("data-world-motion", "ready", {
            timeout: 15000,
          });
          expect(
            game!
              .view(0)
              .nightMarket!.history.some((h) => h.kind === "airport"),
          ).toBe(false);
        } else if (rewardCase) {
          const receipt = page.locator("[data-world-reward]");
          await expect(receipt).toBeVisible();
          await expect(receipt).toContainText("보라");
          await expect(guestPage.locator("[data-world-reward]")).toBeVisible();
          await expect(guestPage.locator("[data-world-reward]")).toContainText(
            "보라",
          );
          const card = page.locator("dialog.nightBoardCard");
          expect(
            await card.evaluate(
              (d) => getComputedStyle(d, "::backdrop").backgroundColor,
            ),
          ).toBe("rgba(0, 0, 0, 0)");
          expect(
            await card.evaluate(
              (d) => getComputedStyle(d, "::backdrop").backdropFilter,
            ),
          ).toBe("none");
          for (const p of [page, guestPage])
            await p.clock.pauseAt(await p.evaluate(() => Date.now() + 100));
          try {
            await campaignDialogMatrix(page, card, info, scenario, true);
          } finally {
            for (const p of [page, guestPage]) await p.clock.resume();
          }
          const cb = await card.boundingBox(),
            mb = await page.locator(".nightMarketMap").boundingBox();
          expect(cb!.x).toBeGreaterThan(mb!.x + mb!.width * 0.1);
          expect(cb!.x + cb!.width).toBeLessThan(mb!.x + mb!.width * 0.9);
          const smallCard = await guestPage
              .locator("dialog.nightBoardCard")
              .boundingBox(),
            smallMap = await guestPage.locator(".nightMarketMap").boundingBox();
          expect(smallCard!.y).toBeGreaterThan(
            smallMap!.y + smallMap!.height * 0.125,
          );
          const north = await guestPage
              .locator('[data-edge="north"]')
              .first()
              .boundingBox(),
            south = await guestPage
              .locator('[data-edge="south"]')
              .first()
              .boundingBox();
          expect(smallCard!.y).toBeGreaterThan(north!.y + north!.height + 4);
          expect(smallCard!.y + smallCard!.height).toBeLessThan(south!.y - 4);
          await guestPage.screenshot({
            path: info.outputPath(scenario + "-card-720p.png"),
          });
          const effect = game!.view(0).nightMarket!.arrivalReward!;
          await expect(receipt).toHaveAttribute(
            "data-world-reward",
            effect.effect,
          );
          await page.screenshot({
            path: info.outputPath(scenario + "-receipt.png"),
          });
          if (scenario === "card-debt") {
            await expect(receipt).toContainText("현금이 부족");
            await receipt.locator("[data-world-reward-close]").click();
            const liquidate = page.locator("[data-world-liquidation-dialog]");
            await expect(liquidate).toBeVisible();
            await expect(
              page.locator('[data-action="marketSell"]'),
            ).toHaveCount(1);
            await liquidate
              .getByRole("button", { name: "은행에 매각" })
              .click();
            await expect.poll(() => game!.titles[2]).toBeNull();
            await expect(liquidate).toHaveCount(0);
            await expect(
              page.locator('[data-market-world-tile="2"]'),
            ).toHaveAttribute("data-market-owner", "none");
          } else if (scenario === "card-bankrupt") {
            await expect(receipt).toContainText("카드 청구액");
            await expect(receipt).toContainText("실제 지불 60,000원");
            await expect(
              page.locator("dialog.outcomeDialog[open]"),
            ).toHaveCount(0);
            await receipt.locator("[data-world-reward-close]").click();
            await expect(
              page.locator("dialog.outcomeDialog[open]"),
            ).toBeVisible();
          } else if (scenario === "ticket-earned") {
            await expect(receipt).toContainText("환승권 +1장");
            await receipt.locator("[data-world-reward-close]").click();
            // Observer can start their turn without an old receipt hiding movement.
            await guestPage.locator("[data-world-reward-close]").click();
            await guestPage
              .getByRole("button", { name: "주사위 굴리기", exact: true })
              .click();
            await expect(page.locator(".nightWorldTraveler")).toContainText(
              "노을",
            );
            await expect(page.locator("dialog[open]")).toHaveCount(0);
          } else {
            await expect(receipt).toContainText(
              effect.amount.toLocaleString("ko-KR") + "원",
            );
            await expect(receipt).toHaveCount(0, { timeout: 7000 }); // no mandatory server stall
          }
          const beforeReload = await page.evaluate(
            () => (window as unknown as { beats: Sample[] }).beats,
          );
          expect(
            beforeReload
              .filter((b) => b.phase === "travel")
              .every((b) => !b.modal),
          ).toBe(true);
          await page.reload();
          await expect(page.locator("[data-world-reward]")).toHaveCount(0);
        }
      }
      const beats = await page.evaluate(
        () => (window as unknown as { beats: Sample[] }).beats,
      );
      expect(
        beats.filter((b) => b.phase === "travel").every((b) => !b.modal),
      ).toBe(true);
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
