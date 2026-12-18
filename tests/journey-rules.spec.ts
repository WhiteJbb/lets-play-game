import { expect, test } from "@playwright/test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { JourneyCity } from "../server/journey-city.ts";
import { JOURNEY_LIFE_MOMENTS } from "../shared/journey-content.ts";
import type { Down, Snapshot, Up } from "../shared/games.ts";

test.use({
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--disable-webgl", "--disable-gpu"],
  },
  reducedMotion: "no-preference",
  viewport: { width: 1280, height: 720 },
});
for (const scenario of [
  "new-event-normal",
  "new-event-fullscreen",
  "retirement-family",
])
  test(
    "Journey expanded rules: " + scenario,
    async ({ page: a, browser }, info) => {
      test.setTimeout(90000);
      const previous = start.journey;
      let game: JourneyCity;
      start.journey = (names) => {
        game = new JourneyCity(names, {
          starter: true,
          events: JOURNEY_LIFE_MOMENTS.filter(
            (e) => e.id === "life-first-project",
          ),
          random: (min, max) =>
            min === 1 && max === 11
              ? scenario === "retirement-family"
                ? 1
                : 4
              : min,
        });
        if (scenario === "retirement-family") {
          for (const p of game.players) {
            p.position = "J7-C01";
            p.cash = 1000;
          }
          const p = game.players[0];
          p.carSeats = 6;
          p.passengers.push(
            { id: "w", role: "spouse", seat: 1, eventId: "w" },
            ...Array.from({ length: 3 }, (_, i) => ({
              id: "c" + i,
              role: "child" as const,
              seat: i + 2,
              eventId: "c",
            })),
          );
          for (let i = 0; i < 2; i++)
            p.cards.push({
              id: "completed" + i,
              definitionId: "life-first-project",
              owner: 0,
              kind: "event",
              title: "완료한 프로젝트 " + i,
              description: "기록된 사건",
              zone: "album",
              status: "applied",
              acquiredTurn: 1,
              cell: "J1-A04",
              retirementValue: 50,
            });
          p.cards.push({
            id: "private-cover",
            definitionId: "repair-cover",
            owner: 0,
            kind: "event",
            title: "정비 보장권",
            description: "미사용 손패",
            zone: "hand",
            status: "stored",
            acquiredTurn: 1,
            cell: "J1-A04",
            ability: "repair",
          });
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
        if (scenario === "new-event-fullscreen") {
          await a.setViewportSize({ width: 1920, height: 1080 });
          await a.keyboard.press("Escape");
          await a
            .getByRole("button", { name: "전체 화면", exact: true })
            .click();
          await expect(a.locator(".roomStage.immersive")).toHaveCount(1);
          await a.getByRole("button", { name: "선택 창 다시 열기" }).click();
        }
        await a.locator('[data-journey-choice="journeyPath:A"]').click();
        await a
          .getByRole("button", { name: "회전판 돌리기", exact: true })
          .click();
        if (scenario === "retirement-family") {
          await expect.poll(() => game!.players[0].retired).toBe(true);
          await expect(
            a.getByRole("button", { name: "내 은퇴 정산", exact: true }),
          ).toBeEnabled({ timeout: 15000 });
          await a
            .getByRole("button", { name: "내 은퇴 정산", exact: true })
            .click();
          const vault = a.locator(".journeyVault[open]");
          await expect(vault).toBeVisible();
          await expect(vault).toContainText("자녀 3명 × 400만 원");
          await expect(vault).toContainText("완료 사건 2장 × 50만 원");
          await expect(vault).toContainText("1번째 은퇴 보너스");
          await expect(vault).toContainText("2,600만 원");
          expect(game!.players[0].cash).toBe(1000);
          expect(
            game!.view(1).journeyCity!.players[0].settlement,
          ).toBeUndefined();
          expect(JSON.stringify(game!.view(1))).not.toContain("private-cover");
          await a.screenshot({
            path: info.outputPath("retirement-private-720.png"),
          });
          await a.keyboard.press("Escape");
          await b
            .getByRole("button", { name: "회전판 돌리기", exact: true })
            .click();
          await expect.poll(() => game!.result).toBeTruthy();
          await expect(a.locator(".journeyVault[open]")).toContainText(
            "최종 순자산",
            { timeout: 15000 },
          );
          expect(game!.players[1].settlement!.arrivalBonus).toBe(200);
          expect(game!.players[0].settlement!.net).toBe(2600);
          const album = a
            .locator(".journeyVault[open]")
            .getByRole("button", { name: "내 카드 펼치기", exact: true });
          await expect(album).toBeInViewport({ ratio: 1 });
          expect(
            await album.evaluate((el) => {
              const r = el.getBoundingClientRect();
              return el.contains(
                document.elementFromPoint(
                  r.x + r.width / 2,
                  r.y + r.height / 2,
                ),
              );
            }),
          ).toBe(true);
          await a.screenshot({
            path: info.outputPath("retirement-final-720.png"),
          });
          await a.reload({ waitUntil: "domcontentloaded" });
          await a
            .getByRole("button", { name: "정산과 순위", exact: true })
            .click();
          await expect(a.locator(".journeyVault[open]")).toContainText(
            "2,600만 원",
          );
          expect(game!.players[0].settlement!.net).toBe(2600);
          expect(
            game!.players[0].cards.filter(
              (c) => c.title === "자녀와 함께한 여정",
            ),
          ).toHaveLength(1);
          expect(game!.players[0].cash).toBe(1000);
        } else {
          const cp = a.locator(".journeyCheckpointDialog[open]");
          await expect(cp).toContainText("급여 입금 +400만 원", {
            timeout: 15000,
          });
          expect(game!.players[0].position).toBe("J1-A03");
          await a.locator(".journeyCheckpointContinue").click();
          await expect(a.locator(".journeyDrawDeck")).toBeVisible({
            timeout: 15000,
          });
          await expect(b.locator(".journeyObserverDraw")).toBeVisible({
            timeout: 15000,
          });
          expect(game!.players[0].position).toBe("J1-A04");
          expect(game!.turn).toBe(0);
          expect(JSON.stringify(game!.view(1))).not.toContain(
            "life-first-project",
          );
          await a.screenshot({ path: info.outputPath(scenario + "-deck.png") });
          await a.locator(".journeyDrawDeck").click();
          await expect(cp).toContainText("+220만 원");
          await expect(cp.locator(".journeyRetirementStamp")).toContainText(
            "은퇴 정산 +50만 원",
          );
          await expect(
            b.locator(".journeyCheckpointDialog[open]"),
          ).toContainText("+220만 원", { timeout: 15000 });
          expect(game!.players[0].cash).toBe(2620);
          expect(game!.turn).toBe(0);
          const box = await cp.boundingBox();
          const size = a.viewportSize()!;
          expect(box && box.y >= 0 && box.y + box.height <= size.height).toBe(
            true,
          );
          await a.screenshot({
            path: info.outputPath(scenario + "-receipt.png"),
          });
          await a.locator(".journeyCheckpointContinue").click();
          await expect.poll(() => game!.turn).toBe(1);
          await expect(cp).toHaveCount(0);
          await expect(a.locator(".journeyRetirementPouch")).toContainText(
            "50만 원",
          );
          await a.getByRole("button", { name: /^내 카드/ }).click();
          await expect(
            a.locator(".journeyVault[open] .journeyRetirementStamp"),
          ).toContainText("은퇴 정산 +50만 원");
          await a.screenshot({
            path: info.outputPath(scenario + "-album.png"),
          });
          await a.reload({ waitUntil: "domcontentloaded" });
          await expect(a.locator(".journeyCity")).toBeVisible();
          await expect(
            a.locator(".journeyCheckpointDialog[open],.journeyDrawDeck"),
          ).toHaveCount(0);
          expect(game!.players[0].cash).toBe(2620);
          expect(
            game!.players[0].cards.filter(
              (c) => c.definitionId === "life-first-project",
            ),
          ).toHaveLength(1);
        }
      } finally {
        await b.close();
        for (const socket of sockets) socket.close();
        server.closeAllConnections();
        await stop();
        start.journey = previous;
      }
    },
  );
