import { expect, test, type Page } from "@playwright/test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { JourneyCity } from "../server/journey-city.ts";
import type { Down, Snapshot, Up } from "../shared/games.ts";

test.use({
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--disable-webgl", "--disable-gpu"],
  },
  reducedMotion: "no-preference",
  viewport: { width: 1440, height: 900 },
});
const dismiss = async (p: Page) => {
  for (
    let i = 0;
    i < 8 && (await p.getByRole("button", { name: "소식 닫기" }).count());
    i++
  )
    await p.getByRole("button", { name: "소식 닫기" }).click();
};
for (const scenario of [
  "queue-normal",
  "queue-fullscreen",
  "wedding",
  "stop-reduced",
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
        events: [],
        random: (min, max) => (min === 1 && max === 11 ? 4 : min),
      });
      if (scenario === "wedding") game.players[0].position = "J3-B01";
      if (scenario === "stop-reduced") game.players[0].position = "J1-C02";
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
      const seat = await host
        .timeout(7000)
        .emitWithAck("request", {
          kind: "create",
          game: "journey",
          name: "가을",
        });
      assert(seat.code && seat.token, seat.error);
      const other = await guest
        .timeout(7000)
        .emitWithAck("request", {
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
      if (scenario === "stop-reduced")
        await a.emulateMedia({ reducedMotion: "reduce" });
      if (scenario === "queue-fullscreen") {
        await a.setViewportSize({ width: 1920, height: 1080 });
        await a.keyboard.press("Escape");
        await a.getByRole("button", { name: "전체 화면", exact: true }).click();
        await expect(a.locator(".roomStage.immersive")).toHaveCount(1);
        await a.getByRole("button", { name: "선택 창 다시 열기" }).click();
      }
      if (scenario.startsWith("queue"))
        await b.getByRole("button", { name: "빠른 진행", exact: true }).click();
      await a.locator('[data-journey-choice="journeyPath:A"]').click();
      await dismiss(a);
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
      if (scenario.startsWith("queue")) {
        await b.locator('[data-journey-choice="journeyPath:B"]').click();
        await dismiss(b);
        await b
          .getByRole("button", { name: "회전판 돌리기", exact: true })
          .click();
        await expect
          .poll(() => game!.view(0).journeyCity!.movement?.actor)
          .toBe(1);
        await expect(a.locator(".journeyRoadRibbon")).toHaveAttribute(
          "data-travel-id",
          String(game!.view(0).journeyCity!.movement!.id),
        );
      }
      await expect(a.locator(".journeyCityTable")).not.toHaveAttribute(
        "data-journey-presentation",
        /spinning|landed|moving/,
      );
      if (scenario !== "stop-reduced") {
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
      await expect(a.locator(".journeyNotice")).toBeVisible();
      if (scenario === "wedding")
        await expect(a.locator(".journeyNotice")).toContainText(
          "배우자가 함께 탔어요",
        );
      else
        await expect(a.locator(".journeyNotice")).toContainText(
          "급여 입금 +400만 원",
        );
      if (scenario === "stop-reduced") {
        await expect(
          a.locator("dialog.journeyDecisionModal[open] .journeyNotice"),
        ).toBeVisible();
        await expect(a.locator(".journeyCareerBack").first()).toBeEnabled();
      }
      const box = await a.locator(".journeyNotice").boundingBox();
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
      await a.reload({ waitUntil: "domcontentloaded" });
      await expect(
        a.locator(".journeyCity[data-renderer=fallback]"),
      ).toBeVisible({ timeout: 30000 });
      await expect(a.locator(".journeyRoadRibbon")).toHaveAttribute(
        "data-travel",
        "parked",
      );
      await expect(a.locator(".journeyNotice")).toHaveCount(0);
      await expect(
        a.locator("[data-spinner=spinning],[data-spinner=landed]"),
      ).toHaveCount(0);
    } finally {
      await b.close();
      for (const socket of sockets) socket.close();
      server.closeAllConnections();
      await stop();
      start.journey = previous;
    }
  });
