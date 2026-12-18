import { expect, test } from "@playwright/test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { JourneyCity } from "../server/journey-city.ts";
import { JOURNEY_CELLS } from "../shared/journey-city.ts";
import type { Down, Snapshot, Up } from "../shared/games.ts";

type Sample = {
  spinner: string;
  result: string;
  car: string;
  phase: string;
  tile: string;
  id: string;
  ms: number;
};
test.use({
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: [
      "--enable-webgl",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
    ],
  },
  viewport: { width: 1440, height: 900 },
  reducedMotion: "no-preference",
});

test("Journey physical mesh stays parked until the real wheel result, then lands each confirmed tile", async ({
  page,
}) => {
  test.skip(
    process.env.JOURNEY_NATIVE_PROOF !== "1",
    "Requires one free native 3D browser slot",
  );
  test.setTimeout(130000);
  const initial = start.journey;
  start.journey = (names) =>
    new JourneyCity(names, {
      starter: true,
      checkpoints: false, // This fixture isolates continuous renderer/spinner behavior.
      events: [],
      random: (min, max) => (min === 1 && max === 11 ? 4 : min),
    });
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
  const origin = "http://127.0.0.1:" + address.port;
  const sockets: Socket<Down, Up>[] = [];
  const peer = (cookie?: string) => {
    const socket: Socket<Down, Up> = io(origin, {
      transports: ["websocket"],
      forceNew: true,
      extraHeaders: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}) },
    });
    sockets.push(socket);
    return socket;
  };
  try {
    const response = await page.request.post(origin + "/api/register", {
      headers: { Origin: origin },
      data: {
        username: "journey_gate",
        password: "local test account passphrase",
        inviteCode,
      },
    });
    expect(response.status()).toBe(201);
    const cookie = (await page.context().cookies(origin))
      .map((c) => c.name + "=" + c.value)
      .join("; ");
    const host = peer(cookie);
    const guest = peer();
    let guestState: Snapshot | undefined;
    guest.on("state", (s) => {
      guestState = s;
    });
    const sent = await host.timeout(7000).emitWithAck("request", {
      kind: "create",
      game: "journey",
      name: "노을",
    });
    assert(sent.code && sent.token, sent.error);
    const seat = await guest
      .timeout(7000)
      .emitWithAck("request", { kind: "join", code: sent.code, name: "하늘" });
    expect(seat.error).toBeUndefined();
    await expect.poll(() => guestState?.players.length).toBe(2);
    expect(
      (
        await host
          .timeout(7000)
          .emitWithAck("request", { kind: "start", rev: guestState!.rev })
      ).error,
    ).toBeUndefined();
    await page.addInitScript(
      ({ url, code, token }) => {
        if (location.origin === url && !sessionStorage.getItem("hanpan.seat"))
          sessionStorage.setItem(
            "hanpan.seat",
            JSON.stringify({ code, token }),
          );
      },
      { url: origin, code: sent.code, token: sent.token },
    );
    await page.goto(origin + "/?room=" + sent.code, {
      waitUntil: "domcontentloaded",
    });
    const city = page.locator(".journeyCity[data-renderer=three] canvas");
    await expect(city).toHaveAttribute("data-car-count", "2", {
      timeout: 45000,
    });
    const initialXZ = () =>
      city.getAttribute("data-car-xz").then((s) =>
        s
          ?.split(",")
          .find((p) => p.startsWith("0:"))
          ?.split(":")
          .slice(1)
          .join(","),
      );
    await page.locator('[data-journey-choice="journeyPath:A"]').press("Enter");
    const roll = page.getByRole("button", {
      name: "회전판 돌리기",
      exact: true,
    });
    await expect(roll).toBeEnabled();
    const originXZ = await initialXZ();
    assert(originXZ);
    console.log("Journey true WebGL ready, car parked at", originXZ);
    await page.evaluate(() => {
      const samples: Sample[] = [];
      (window as typeof window & { journeyGate?: Sample[] }).journeyGate =
        samples;
      const trace = () => {
        const c = document.querySelector<HTMLCanvasElement>(
          ".journeyCity canvas",
        );
        const wheel = document.querySelector<HTMLElement>(".journeySpinner");
        if (c) {
          const sample: Sample = {
            spinner: wheel?.dataset.spinner ?? "",
            result:
              wheel?.querySelector(".journeySpoolHub b")?.textContent ?? "",
            car:
              c.dataset.carXz
                ?.split(",")
                .find((row) => row.startsWith("0:"))
                ?.split(":")
                .slice(1)
                .join(",") ?? "",
            phase: c.dataset.travel ?? "",
            tile: c.dataset.travelCell ?? "",
            id: c.dataset.travelId ?? "",
            ms: Math.round(performance.now()),
          };
          const last = samples.at(-1);
          if (
            !last ||
            !(
              ["spinner", "result", "car", "phase", "tile", "id"] as const
            ).every((k) => sample[k] === last[k])
          )
            samples.push(sample);
        }
        requestAnimationFrame(trace);
      };
      requestAnimationFrame(trace);
    });
    await roll.press("Enter");
    await expect
      .poll(() => guestState?.table?.journeyCity?.movement?.roll, {
        timeout: 12000,
      })
      .toBe(4);
    const move = guestState!.table!.journeyCity!.movement!;
    expect(move.path).toEqual(["J1-A01", "J1-A02", "J1-A03", "J1-A04"]);
    expect(guestState!.table!.journeyCity!.players[0].position).toBe("J1-A04");

    const trace = () =>
      page.evaluate(
        () =>
          (window as typeof window & { journeyGate?: Sample[] }).journeyGate ??
          [],
      );
    await expect
      .poll(
        async () => {
          const samples = await trace();
          return samples.some(
            (r) => r.id === String(move.id) && r.phase === "parked",
          );
        },
        { timeout: 40000 },
      )
      .toBe(true);
    const frames = await trace();
    console.log(
      "Journey observed paint samples",
      frames.filter(
        (r) =>
          r.spinner === "spinning" ||
          r.spinner === "landed" ||
          r.phase === "tile" ||
          r.phase === "parked",
      ),
    );
    const spinning = frames.filter((r) => r.spinner === "spinning");
    const settled = frames.filter((r) => r.spinner === "landed");
    expect(spinning.length).toBeGreaterThan(0);
    expect(settled.length).toBeGreaterThan(0);
    expect(settled.every((r) => r.result.startsWith("4"))).toBe(true);
    for (const row of [...spinning, ...settled]) expect(row.car).toBe(originXZ);
    const firstMovement = frames.find(
      (r) => r.id === String(move.id) && r.car !== originXZ,
    )!;
    expect(firstMovement.ms - settled[0].ms).toBeGreaterThanOrEqual(300);
    expect(firstMovement.ms - spinning[0].ms).toBeGreaterThanOrEqual(1100);
    const visited = frames.filter(
      (r) => r.id === String(move.id) && r.phase === "tile",
    );
    expect([...new Set(visited.map((r) => r.tile))]).toEqual(move.path);
    for (const sample of visited) {
      const p = JOURNEY_CELLS[sample.tile].position;
      expect(sample.car).toBe([p.x, p.z].map((n) => n.toFixed(3)).join(","));
    }
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(city).toHaveAttribute("data-travel", "parked", {
      timeout: 45000,
    });
    await expect(
      page.locator('[data-spinner="spinning"],[data-spinner="landed"]'),
    ).toHaveCount(0);
    console.log(
      "Journey no wheel replay on reload; final mesh",
      await initialXZ(),
    );
  } finally {
    for (const socket of sockets) socket.close();
    server.closeAllConnections();
    await stop();
    start.journey = initial;
  }
});
