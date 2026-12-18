import { expect, test } from "@playwright/test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { JourneyCity } from "../server/journey-city.ts";
import {
  JOURNEY_LIFE_MOMENTS,
  JOURNEY_JOBS,
  JOURNEY_HOMES,
} from "../shared/journey-content.ts";
import type { Down, Snapshot, Up } from "../shared/games.ts";

test.use({
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--disable-webgl", "--disable-gpu"],
  },
  reducedMotion: "no-preference",
  viewport: { width: 1440, height: 900 },
});
for (const scenario of [
  "paydays-normal",
  "paydays-fullscreen",
  "event-deck",
  "wedding-reduced",
  "maturity-stop",
])
  test(`Journey real two-client ${scenario}: route and outcome receipt`, async ({
    page: a,
    browser,
  }, info) => {
    test.setTimeout(90000);
    const previous = start.journey;
    let game: JourneyCity;
    start.journey = (names) => {
      game = new JourneyCity(names, {
        starter: true,
        events:
          scenario === "event-deck"
            ? JOURNEY_LIFE_MOMENTS.filter((e) => e.id === "life-first-project")
            : [],
        random: (min, max) =>
          min === 1 && max === 11
            ? scenario === "maturity-stop"
              ? 1
              : scenario === "event-deck"
                ? 2
                : scenario === "wedding-reduced"
                  ? 3
                  : 10
            : min,
      });
      if (scenario === "wedding-reduced") game.players[0].position = "J3-B01";
      if (scenario === "maturity-stop") {
        const p = game.players[0];
        p.position = "J6-C05";
        const card = {
          id: "maturity-fixture",
          definitionId: "deposit",
          owner: 0,
          kind: "investment" as const,
          title: "정기 예금",
          description: "만기 회수",
          zone: "table" as const,
          status: "active" as const,
          acquiredTurn: 1,
          cell: "J6-A01",
          amount: -500,
        };
        p.cards.push(card);
        p.investment = { type: "deposit", card };
      }
      // Seed an owned collection to inspect every artwork family through the real private view.
      if (scenario === "paydays-fullscreen") {
        const job = JOURNEY_JOBS[0],
          home = JOURNEY_HOMES[0];
        game.players[0].cards.push(
          {
            id: "fixture-job",
            owner: 0,
            kind: "job",
            definitionId: job.id,
            title: job.title,
            description: job.description,
            amount: job.salary,
            zone: "table",
            status: "active",
            acquiredTurn: 1,
            cell: "J1-C06",
          },
          {
            id: "fixture-home",
            owner: 0,
            kind: "home",
            definitionId: home.id,
            title: home.title,
            description: home.description,
            amount: -home.price,
            zone: "table",
            status: "active",
            acquiredTurn: 1,
            cell: "J3-C06",
          },
          {
            id: "fixture-fund",
            owner: 0,
            kind: "investment",
            definitionId: "deposit",
            title: "정기 예금",
            description: "다음 정차 지점에서 회수해요.",
            amount: 300,
            zone: "table",
            status: "active",
            acquiredTurn: 1,
            cell: "J6-A01",
          },
          {
            id: "fixture-family",
            owner: 0,
            kind: "keepsake",
            definitionId: "marriage",
            title: "결혼",
            description: "두 사람이 함께 달리는 여정.",
            zone: "album",
            status: "applied",
            acquiredTurn: 1,
            cell: "J3-B03",
          },
          {
            id: "fixture-held",
            owner: 0,
            kind: "event",
            definitionId: "repair-cover",
            title: "정비 보장권",
            description: "정비 사건에서 지출 대신 사용할 수 있어요.",
            zone: "hand",
            status: "stored",
            acquiredTurn: 1,
            cell: "J1-A02",
            ability: "repair",
          },
        );
      }

      return game;
    };
    const inviteCode = randomBytes(28).toString("base64url");
    const { app, server, stop } = createApp({
      dbPath: ":memory:",
      signupInviteCode: inviteCode,
    });
    app.use(express.static("dist"));
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address !== "string");
    const url = "http://127.0.0.1:" + address.port;
    const sockets: Socket<Down, Up>[] = [];
    const peer = (cookie?: string) => {
      const s: Socket<Down, Up> = io(url, {
        transports: ["websocket"],
        forceNew: true,
        extraHeaders: { Origin: url, ...(cookie ? { Cookie: cookie } : {}) },
      });
      sockets.push(s);
      return s;
    };
    const b = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "no-preference",
    });
    try {
      expect(
        (
          await a.request.post(url + "/api/register", {
            headers: { Origin: url },
            data: {
              username: "journey_receipt",
              password: "isolated local testing password",
              inviteCode,
            },
          })
        ).status(),
      ).toBe(201);
      const cookie = (await a.context().cookies(url))
        .map((c) => c.name + "=" + c.value)
        .join("; ");
      const host = peer(cookie),
        guest = peer();
      let snapshot: Snapshot | undefined;
      guest.on("state", (s) => (snapshot = s));
      const seat = await host.timeout(7000).emitWithAck("request", {
        kind: "create",
        game: "journey",
        name: "가을",
      });
      assert(seat.code && seat.token, seat.error);
      const other = await guest.timeout(7000).emitWithAck("request", {
        kind: "join",
        code: seat.code,
        name: "겨울",
      });
      assert(other.token, other.error);
      await expect.poll(() => snapshot?.players.length).toBe(2);
      expect(
        (
          await host
            .timeout(7000)
            .emitWithAck("request", { kind: "start", rev: snapshot!.rev })
        ).error,
      ).toBeUndefined();
      for (const [p, token] of [
        [a, seat.token],
        [b, other.token],
      ] as const) {
        await p.addInitScript(
          ({ url, code, token }) => {
            if (
              location.origin === url &&
              !sessionStorage.getItem("hanpan.seat")
            )
              sessionStorage.setItem(
                "hanpan.seat",
                JSON.stringify({ code, token }),
              );
          },
          { url, code: seat.code, token },
        );
        await p.goto(url + "/?room=" + seat.code, {
          waitUntil: "domcontentloaded",
        });
        await expect(
          p.locator(".journeyCity[data-renderer=fallback]"),
        ).toBeVisible({ timeout: 30000 });
      }
      if (scenario === "wedding-reduced")
        await a.emulateMedia({ reducedMotion: "reduce" });
      if (scenario === "paydays-fullscreen") {
        await a.setViewportSize({ width: 1920, height: 1080 });
        await a.keyboard.press("Escape");
        await a.getByRole("button", { name: "전체 화면", exact: true }).click();
        await expect(a.locator(".roomStage.immersive")).toHaveCount(1);
        await a.getByRole("button", { name: "선택 창 다시 열기" }).click();
      }
      await a.locator('[data-journey-choice="journeyPath:A"]').click();
      await expect(
        a.getByRole("button", { name: "회전판 돌리기", exact: true }),
      ).toBeEnabled();
      await a.evaluate(() => {
        const frames: {
          id: string;
          cell: string;
          step: string;
          phase: string;
          wheel: string;
          time: number;
        }[] = [];
        (window as any).receiptTrace = frames;
        const poll = () => {
          const road =
            document.querySelector<HTMLElement>(".journeyRoadRibbon");
          if (road) {
            const f = {
              id: road.dataset.travelId ?? "",
              cell: road.dataset.travelCell ?? "",
              step: road.dataset.travelStep ?? "",
              phase: road.dataset.travel ?? "",
              wheel:
                document.querySelector<HTMLElement>(".journeySpinner")?.dataset
                  .spinner ?? "",
              time: performance.now(),
            };
            if (
              !frames.length ||
              JSON.stringify({ ...frames.at(-1), time: 0 }) !==
                JSON.stringify({ ...f, time: 0 })
            )
              frames.push(f);
          }
          requestAnimationFrame(poll);
        };
        requestAnimationFrame(poll);
      });
      await a
        .getByRole("button", { name: "회전판 돌리기", exact: true })
        .click();
      await expect
        .poll(() => game!.view(0).journeyCity!.movement?.actor)
        .toBe(0);
      const first = structuredClone(game!.view(0).journeyCity!.movement!);
      const checkpoint = a.locator("dialog.journeyCheckpointDialog[open]");
      if (scenario === "event-deck") {
        await expect(a.locator(".journeyDrawDeck")).toBeVisible();
        await expect(b.locator(".journeyObserverDraw")).toBeVisible();
        expect(game!.view(0).journeyCity!.pending!.kind).toBe("event-draw");
        expect(JSON.stringify(game!.view(1))).not.toContain(
          "life-first-project",
        );
        await a.screenshot({ path: info.outputPath("event-deck-before.png") });
        const secretKey = game!.view(0).journeyCity!.pending!.options[0].key;
        await a.reload({ waitUntil: "domcontentloaded" });
        await expect(a.locator(".journeyDrawDeck")).toBeVisible();
        expect(game!.view(0).journeyCity!.pending!.options[0].key).toBe(
          secretKey,
        );
        await a.locator(".journeyDrawDeck").click();
      }
      await expect(checkpoint).toBeVisible({ timeout: 15000 });
      await expect(b.locator(".journeyCheckpointDialog[open]")).toBeVisible({
        timeout: 15000,
      });
      expect(await b.locator(".journeyCheckpointContinue").count()).toBe(0);
      expect(game!.turn).toBe(0);
      const cp = structuredClone(game!.view(0).journeyCity!.checkpoint!);
      const balance = game!.players[0].cash;
      if (scenario.startsWith("paydays")) {
        expect(cp.remaining).toBe(7);
        expect(game!.players[0].position).toBe("J1-A03");
        await expect(checkpoint).toContainText("급여 입금 +400만 원");
      } else if (scenario === "wedding-reduced") {
        expect(game!.players[0].position).toBe("J3-B03");
        await expect(checkpoint).toContainText("배우자가 함께 탔어요");
        await expect(
          checkpoint.locator('[data-journey-art="moment-family"] img'),
        ).toBeVisible();
      } else if (scenario === "maturity-stop") {
        await expect(checkpoint).toContainText("정기 예금");
        await expect(a.locator(".journeyDecisionModal[open]")).toHaveCount(0);
        expect(game!.players[0].position).toBe("J6-C06");
      } else await expect(checkpoint).toContainText("+220만 원");
      await a.waitForTimeout(750);
      expect(game!.players[0].cash).toBe(balance);
      expect(game!.turn).toBe(0);
      expect(game!.view(0).journeyCity!.checkpoint!.id).toBe(cp.id);
      await expect(checkpoint.locator("img")).toBeVisible();
      expect(
        await checkpoint
          .locator("img")
          .evaluate(
            (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
          ),
      ).toBe(true);
      const box = await checkpoint.boundingBox();
      assert(box);
      const size = a.viewportSize()!;
      expect(
        box.x >= 0 &&
          box.y >= 0 &&
          box.x + box.width <= size.width &&
          box.y + box.height <= size.height,
      ).toBe(true);
      await a.screenshot({ path: info.outputPath(scenario + ".png") });
      await b.screenshot({ path: info.outputPath(scenario + "-observer.png") });
      if (scenario === "paydays-normal") {
        const frames = await a.evaluate(
          () =>
            (window as any).receiptTrace as {
              id: string;
              cell: string;
              phase: string;
              wheel: string;
              time: number;
            }[],
        );
        const move = frames.filter((f) => f.id === String(first.id));
        expect(
          [
            ...new Set(
              move.filter((f) => f.phase === "tile").map((f) => f.cell),
            ),
          ].filter((id) => id !== first.from),
        ).toEqual(first.path);
        const landed = move.find((f) => f.wheel === "landed");
        assert(landed);
        expect(
          move
            .filter((f) => ["spinning", "landed"].includes(f.wheel))
            .every((f) => f.cell === first.from),
        ).toBe(true);
        const travelled = move.find((f) => f.cell === first.path[0]);
        assert(travelled);
        expect(travelled.time - landed.time).toBeGreaterThanOrEqual(300);
      }
      await a.reload({ waitUntil: "domcontentloaded" });
      await expect(checkpoint).toBeVisible({ timeout: 15000 });
      expect(game!.view(0).journeyCity!.checkpoint!.id).toBe(cp.id);
      expect(game!.players[0].cash).toBe(balance);
      await expect(
        a.locator('[data-spinner="spinning"],[data-spinner="landed"]'),
      ).toHaveCount(0);
      await a.locator(".journeyCheckpointContinue").click();
      if (scenario.startsWith("paydays")) {
        await expect(checkpoint).toBeVisible({ timeout: 15000 });
        await expect(checkpoint).not.toHaveAttribute(
          "data-journey-checkpoint",
          cp.id,
        );
        expect(game!.players[0].position).toBe("J1-C03");
        expect(game!.view(0).journeyCity!.checkpoint!.remaining).toBe(1);
        expect(game!.players[0].cash).toBe(balance + 400);
        expect(game!.turn).toBe(0);
        await expect(
          a.locator('[data-spinner="spinning"],[data-spinner="landed"]'),
        ).toHaveCount(0);
        await a.locator(".journeyCheckpointContinue").click();
      }
      if (scenario === "maturity-stop") {
        await expect(
          a.locator('[data-journey-choice="journeyPath:A"]'),
        ).toBeVisible();
        expect(game!.players[0].position).toBe("J6-C06");
        await a.locator('[data-journey-choice="journeyPath:A"]').click();
      }
      await expect.poll(() => game!.turn).toBe(1);
      await expect(checkpoint).toHaveCount(0);
      await expect(
        b.locator('[data-journey-choice="journeyPath:A"]'),
      ).toBeVisible();
      await a.getByRole("button", { name: /^내 카드/ }).click();
      await expect(a.locator(".journeyVault[open]")).toBeVisible();
      const cards = a.locator(".journeyVaultDeck .journeyPhysicalCard");
      expect(await cards.count()).toBeGreaterThan(0);
      for (const img of await cards.locator("img").all())
        expect(
          await img.evaluate(
            (im: HTMLImageElement) => im.complete && im.naturalWidth > 0,
          ),
        ).toBe(true);
      if (scenario === "paydays-fullscreen") {
        expect(await cards.count()).toBe(6);
        for (const kind of ["job", "home", "investment", "keepsake", "event"])
          await expect(
            a
              .locator(`.journeyVaultDeck [data-card-kind="${kind}"] img`)
              .first(),
          ).toBeVisible();
        await a.getByRole("button", { name: "손패 1", exact: true }).click();
        await expect(a.locator(".journeyVaultDeck button")).toHaveCount(1);
        await a.getByRole("button", { name: "전체 6", exact: true }).click();
        expect(JSON.stringify(game!.view(1))).not.toContain("fixture-held");
      }
      await a.screenshot({ path: info.outputPath(scenario + "-album.png") });
    } finally {
      await b.close();
      for (const socket of sockets) socket.close();
      server.closeAllConnections();
      await stop();
      start.journey = previous;
    }
  });
