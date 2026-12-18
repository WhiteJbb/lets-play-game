import { expect, test } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { io } from "socket.io-client";
import type { Snapshot } from "../shared/games.ts";
import { createApp } from "../server/app.ts";
import { NightMarket } from "../server/night-market.ts";
import { start } from "../server/engine.ts";

test.use({
  viewport: { width: 1440, height: 900 },
  reducedMotion: "no-preference",
  actionTimeout: 12000,
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--no-sandbox", "--disable-webgl", "--disable-gpu"],
  },
});

test("World Trip no-WebGL live rolls and reconnect never hold authoritative actions", async ({
  page,
}) => {
  test.setTimeout(130_000);
  const prior = start["world-trip"];
  const dice = [2, 3, 1, 1];
  start["world-trip"] = (names) => {
    const g = new NightMarket(names, { die: () => dice.shift() ?? 1 });
    g.positions[0] = 8;
    return g;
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
  if (!address || typeof address === "string") throw new Error("local fixture");
  const url = "http://127.0.0.1:" + address.port;
  const guest = io(url, {
    transports: ["websocket"],
    extraHeaders: { Origin: url },
  });
  let snapshot: Snapshot | undefined;
  guest.on("state", (value: Snapshot) => {
    snapshot = value;
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const world = page.locator(".nightWorld");
  page.on("pageerror", (e) =>
    console.log("World fixture page error", e.message),
  );
  page.on("response", (r) => {
    if (r.status() >= 400)
      console.log(
        "World fixture request failed",
        r.status(),
        new URL(r.url()).pathname,
      );
  });
  try {
    await page.addInitScript(() => {
      const scope = window as typeof window & { beats: string[] };
      scope.beats = [];
      new MutationObserver(() => {
        const phase =
          document.querySelector<HTMLElement>(".nightWorld")?.dataset
            .worldMotion;
        if (phase && scope.beats.at(-1) !== phase) scope.beats.push(phase);
      }).observe(document, {
        attributeFilter: ["data-world-motion"],
        childList: true,
        subtree: true,
      });
    });
    const signup = await page.request.post(url + "/api/register", {
      headers: { Origin: url },
      data: {
        username: "world_timing",
        password: "local world test passphrase",
        inviteCode,
      },
    });
    expect(signup.status()).toBe(201);
    const cookie = (await page.context().cookies(url))
      .map((c) => c.name + "=" + c.value)
      .join("; ");
    const seed = io(url, {
      transports: ["websocket"],
      extraHeaders: { Origin: url, Cookie: cookie },
    });
    try {
      let host: Snapshot | undefined;
      seed.on("state", (value: Snapshot) => {
        host = value;
      });
      const seat = await seed.timeout(6000).emitWithAck("request", {
        kind: "create",
        game: "world-trip",
        name: "보라",
      });
      expect(seat.error).toBeUndefined();
      expect(
        (
          await guest.timeout(6000).emitWithAck("request", {
            kind: "join",
            code: seat.code,
            name: "노을",
          })
        ).error,
      ).toBeUndefined();
      await expect.poll(() => host?.players.length).toBe(2);
      expect(
        (
          await seed
            .timeout(6000)
            .emitWithAck("request", { kind: "start", rev: host!.rev })
        ).error,
      ).toBeUndefined();
      await page.addInitScript(
        ({ code, token, origin }) => {
          if (
            location.origin === origin &&
            !sessionStorage.getItem("hanpan.seat")
          )
            sessionStorage.setItem(
              "hanpan.seat",
              JSON.stringify({ code, token }),
            );
        },
        { code: seat.code, token: seat.token, origin: url },
      );
      await page.goto(url + "/?room=" + seat.code, {
        waitUntil: "domcontentloaded",
      });
    } finally {
      seed.disconnect();
    }
    await expect(world).toHaveAttribute("data-market-3d", "fallback", {
      timeout: 45000,
    });
    await expect(world.locator("[data-market-world-tile]")).toHaveCount(32);
    await button("주사위 굴리기").click();
    await expect
      .poll(() => snapshot?.table?.nightMarket?.positions[0])
      .toBe(13);
    await expect(world).toHaveAttribute(
      "data-world-motion-id",
      String(snapshot!.table!.nightMarket!.movement!.id),
      { timeout: 10000 },
    );
    await expect(world).toHaveAttribute("data-world-motion", "ready", {
      timeout: 20000,
    });
    await expect(world.locator(".nightWorldDiceResult")).toHaveCount(0);
    await expect(
      world.locator('[data-market-world-tile="13"] .nightWorldFallbackPawns'),
    ).toContainText("1");
    await page.setViewportSize({ width: 1280, height: 720 });
    await page
      .locator('dialog [data-market-choice="marketSkip"]')
      .click();
    await expect
      .poll(() => snapshot?.table?.moves.some((m) => m.key.startsWith("roll@")))
      .toBe(true);
    const key = snapshot!.table!.moves.find((m) =>
      m.key.startsWith("roll@"),
    )!.key;
    expect(
      (
        await guest
          .timeout(5000)
          .emitWithAck("request", { kind: "move", rev: snapshot!.rev, key })
      ).error,
    ).toBeUndefined();
    await expect.poll(() => snapshot?.table?.nightMarket?.positions[1]).toBe(2);
    await expect(world).toHaveAttribute("data-world-motion", "ready", {
      timeout: 20000,
    });

    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload();
    await expect(world).toHaveAttribute("data-market-3d", "fallback", {
      timeout: 45000,
    });
    await expect(world).toHaveAttribute("data-world-motion", "ready", {
      timeout: 20000,
    });
    expect(
      await page.evaluate(
        () => (window as typeof window & { beats: string[] }).beats,
      ),
    ).toEqual(["ready"]);
  } finally {
    guest.disconnect();
    start["world-trip"] = prior;
    server.closeAllConnections();
    await stop();
  }
});
