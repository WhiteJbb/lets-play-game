import { chooseOption } from "./table-select-driver.ts";
import { expect, test, type Page } from "@playwright/test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { Domino } from "../server/boards.ts";
import { start } from "../server/engine.ts";
import type { Down, Snapshot, Up } from "../shared/games.ts";

test("Domino pips preserve both face values at desktop sizes and in native fullscreen", async ({
  browser,
}, info) => {
  const observations = [];
  for (const dpr of [1, 2]) {
    const context = await browser.newContext({
      deviceScaleFactor: dpr,
      viewport: { width: 1280, height: 720 },
    });
    await context.addInitScript(() => {
      let seed = 180170921;
      const original = crypto.getRandomValues.bind(crypto);
      Object.defineProperty(crypto, "getRandomValues", {
        configurable: true,
        value: (values: ArrayBufferView<ArrayBuffer>) => {
          if (values instanceof Uint32Array && values.length === 1) {
            seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
            values[0] = seed;
            return values;
          }
          return original(values);
        },
      });
    });
    const page = await context.newPage();
    await page.goto(
      process.env.DOMINO_PREVIEW_ORIGIN ?? "http://127.0.0.1:4318/debug",
    );
    await chooseOption(page.getByLabel("미리볼 게임"), "domino");
    await page.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
    await page.getByRole("button", { name: "게임 시작", exact: true }).click();
    const stage = page.locator(".roomStage");
    const track = stage.locator(".dominoTrack");
    const handTile = stage
      .locator(".boneRail button:enabled:not([aria-label^='0 · 0'])")
      .first();
    const initial = await handTile.getAttribute("aria-label");
    await handTile.click();
    await expect(track.locator(".materialBone")).not.toHaveCount(0);
    await expect(track.locator(".materialBone").first()).toHaveAttribute(
      "aria-label",
      initial!.replace(" 도미노 패", "").split(" · ").reverse().join("·"),
    );
    for (const [width, height] of [
      [1280, 720],
      [1440, 900],
      [1920, 1080],
    ]) {
      await page.setViewportSize({ width, height });
      for (const native of [false, true]) {
        if (native) {
          await page
            .getByRole("button", { name: "전체 화면", exact: true })
            .click();
          await expect(stage).toHaveAttribute("data-fullscreen", "native");
          expect(await page.evaluate(() => !!document.fullscreenElement)).toBe(
            true,
          );
        }
        const row = await track
          .locator(".materialBone")
          .first()
          .evaluate((tile) => {
            const rect = tile.getBoundingClientRect();
            const surface = tile.querySelector("svg.boneSurface");
            const pips = [
              ...tile.querySelectorAll<SVGCircleElement>(
                ".boneHalf circle[data-pip]",
              ),
            ];
            const pip = pips[0]?.getBoundingClientRect();
            return {
              w: rect.width,
              h: rect.height,
              pipW: pip?.width,
              surfaces: tile.querySelectorAll("svg.boneSurface").length,
              divider: !!surface?.querySelector(".boneDivider"),
              rasterFaces: [...tile.querySelectorAll(".boneHalf")].some(
                (n) => getComputedStyle(n).backgroundImage !== "none",
              ),
              flippedFaces: [...tile.querySelectorAll(".boneHalf")].some(
                (n) => getComputedStyle(n).transform !== "none",
              ),
            };
          });
        const faces = await stage
          .locator(".materialBone")
          .evaluateAll((tiles) =>
            tiles.map((tile) =>
              [...tile.querySelectorAll(".boneHalf")].map((half) => [
                Number((half as HTMLElement).dataset.face),
                half.querySelectorAll("[data-pip]").length,
              ]),
            ),
          );
        expect(faces.length).toBeGreaterThan(4);
        expect(
          faces.every(
            (tile) =>
              tile.length === 2 &&
              tile.every(([face, actual]) => face === actual),
          ),
        ).toBe(true);
        expect(row).toMatchObject({
          surfaces: 1,
          divider: true,
          rasterFaces: false,
          flippedFaces: false,
        });
        expect(row.w / row.h).toBeCloseTo(2, 1);
        expect(row.w).toBeGreaterThanOrEqual(native ? 79 : 65);
        expect(row.pipW).toBeGreaterThan(5);
        observations.push({ width, height, dpr, native, ...row });
        if (
          process.env.DOMINO_PROOF &&
          ((width === 1440 && native && dpr === 2) ||
            (width === 1280 && !native && dpr === 1))
        ) {
          await stage.locator(".dominoScene").screenshot({
            path: info.outputPath(
              `${process.env.DOMINO_PROOF}-${width}-${dpr}-${native ? "fullscreen" : "window"}.jpg`,
            ),
            quality: 91,
            timeout: 13000,
          });
        }
        if (native) {
          await page
            .getByRole("button", { name: "전체 화면 종료", exact: true })
            .click();
          await expect(stage).toHaveAttribute("data-fullscreen", "normal");
        }
      }
    }
    await context.close();
  }
  console.log("DOMINO_SIZE_PROBE", JSON.stringify(observations));
});

test("Domino keeps real chain orientation after a second live seat joins the right end", async ({
  page,
  browser,
}) => {
  const previous = start.domino;
  start.domino = (names) => {
    const game = new Domino(names);
    // Fixed valid deals, actual rules. 6·1 starts as 1·6; the right match looks for 6, then leaves 5.
    game.hands = [
      [
        [6, 1],
        [2, 0],
      ],
      [
        [6, 5],
        [3, 0],
      ],
    ];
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
  const addr = server.address();
  assert(addr && typeof addr !== "string");
  const origin = "http://127.0.0.1:" + addr.port;
  const sockets: Socket<Down, Up>[] = [];
  const raw = (cookie?: string) => {
    const socket: Socket<Down, Up> = io(origin, {
      transports: ["websocket"],
      forceNew: true,
      extraHeaders: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}) },
    });
    sockets.push(socket);
    return socket;
  };
  const mount = async (target: Page, code: string, token: string) => {
    await target.addInitScript(
      ({ origin, code, token }) => {
        if (location.origin === origin)
          sessionStorage.setItem(
            "hanpan.seat",
            JSON.stringify({ code, token }),
          );
      },
      { origin, code, token },
    );
    await target.goto(origin + "/?room=" + code, {
      waitUntil: "domcontentloaded",
    });
  };
  const guestPage = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
  });
  try {
    const response = await page.request.post(origin + "/api/register", {
      headers: { Origin: origin },
      data: {
        username: "domino_fixture",
        password: "Local Domino seat only",
        inviteCode,
      },
    });
    expect(response.status()).toBe(201);
    const cookie = (await page.context().cookies(origin))
      .map((c) => c.name + "=" + c.value)
      .join("; ");
    const host = raw(cookie),
      guest = raw();
    let current: Snapshot | undefined;
    guest.on("state", (s) => {
      current = s;
    });
    const room = await host
      .timeout(8000)
      .emitWithAck("request", { kind: "create", game: "domino", name: "가을" });
    assert(room.code && room.token, room.error);
    const other = await guest
      .timeout(8000)
      .emitWithAck("request", { kind: "join", code: room.code, name: "겨울" });
    assert(other.token, other.error);
    await expect.poll(() => current?.players.length).toBe(2);
    expect(
      (
        await host
          .timeout(8000)
          .emitWithAck("request", { kind: "start", rev: current!.rev })
      ).error,
    ).toBeUndefined();
    await mount(page, room.code, room.token);
    await page
      .getByRole("button", { name: "6 · 1 도미노 패", exact: true })
      .click();
    await expect(page.locator(".dominoTrack .materialBone")).toHaveAttribute(
      "aria-label",
      "1·6",
    );
    await mount(guestPage, room.code, other.token);
    await guestPage
      .getByRole("button", { name: "6 · 5 도미노 패", exact: true })
      .click();
    for (const viewport of [page, guestPage]) {
      const placed = viewport.locator(".dominoTrack .materialBone");
      await expect(placed).toHaveCount(2);
      expect(
        await placed.evaluateAll((tiles) =>
          tiles.map((tile) =>
            [...tile.querySelectorAll(".boneHalf")].map((half) => [
              Number(half.getAttribute("data-face")),
              half.querySelectorAll("circle[data-pip]").length,
            ]),
          ),
        ),
      ).toEqual([
        [
          [1, 1],
          [6, 6],
        ],
        [
          [6, 6],
          [5, 5],
        ],
      ]);
      const counts = await placed
        .last()
        .locator("svg")
        .evaluate((graphic) => {
          return [...graphic.querySelectorAll(".boneHalf")].map((half) =>
            [...half.querySelectorAll("circle")].map((p) =>
              Number(p.getAttribute("cx")),
            ),
          );
        });
      expect(Math.max(...counts[0])).toBeLessThan(48);
      expect(Math.min(...counts[1])).toBeGreaterThan(48);
    }
  } finally {
    await guestPage.close();
    sockets.forEach((s) => s.disconnect());
    stop();
    start.domino = previous;
  }
});
