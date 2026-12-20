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
import { JOURNEY_JOBS } from "../shared/journey-content.ts";

test.use({
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--disable-webgl", "--disable-gpu"],
  },
  viewport: { width: 1440, height: 900 },
  reducedMotion: "no-preference",
});

test("Journey blind fan reveals one career on Enter, and visible house cards respect the actual wallet", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(180000);
  const previous = start.journey;
  let game: JourneyCity | undefined;
  start.journey = (names) => {
    game = new JourneyCity(names, {
      events: [],
      random: (min) => min,
    });
    game.players[0].position = "J1-C05";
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
  const origin = "http://127.0.0.1:" + address.port;
  const sockets: Socket<Down, Up>[] = [];
  let viewer: Page | undefined;
  function peer(cookie?: string) {
    const socket: Socket<Down, Up> = io(origin, {
      transports: ["websocket"],
      forceNew: true,
      extraHeaders: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}) },
    });
    sockets.push(socket);
    return socket;
  }
  const artRequests = new Set<string>();
  page.on("request", (r) => {
    if (/\/(job-|home-|card-back)/.test(new URL(r.url()).pathname))
      artRequests.add(r.url());
  });
  try {
    const registered = await page.request.post(origin + "/api/register", {
      headers: { Origin: origin },
      data: {
        username: "journey_cards",
        password: "local proof only passphrase",
        inviteCode,
      },
    });
    expect(registered.status()).toBe(201);
    expect(
      (
        await page.request.post(origin + "/api/account/nickname", {
          headers: { Origin: origin },
          data: { displayName: "가을" },
        })
      ).status(),
    ).toBe(200);
    const cookie = (await page.context().cookies(origin))
      .map((c) => c.name + "=" + c.value)
      .join("; ");
    const rawHost = peer(cookie);
    const guest = peer();
    let snapshot: Snapshot | undefined;
    guest.on("state", (s) => {
      snapshot = s;
    });
    const seat = await rawHost.timeout(7000).emitWithAck("request", {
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
        await rawHost
          .timeout(7000)
          .emitWithAck("request", { kind: "start", rev: snapshot!.rev })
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
      { url: origin, code: seat.code, token: seat.token },
    );
    await page.goto(origin + "/?room=" + seat.code, {
      waitUntil: "domcontentloaded",
    });
    const work = page.locator('[data-journey-choice="journeyPath:A"]');
    const modal = page.locator("dialog.journeyDecisionModal[open]");
    const fit = async (kind: string, still = kind) => {
      await expect(modal).toHaveAttribute("data-journey-prompt", kind);
      const original = page.viewportSize()!;
      const fullscreen = await page.evaluate(
        () => !!document.fullscreenElement,
      );
      for (const [width, height] of fullscreen
        ? [[original.width, original.height]]
        : [
            [1152, 768],
            [1280, 720],
            [1440, 900],
            [1744, 1350],
            [1920, 1080],
            [2560, 1080],
          ]) {
        if (!fullscreen) await page.setViewportSize({ width, height });
        await page.waitForTimeout(70);
        expect(
          await modal.evaluate((node) => {
            const rect = node.getBoundingClientRect();
            return (
              Math.abs(rect.left + rect.width / 2 - innerWidth / 2) <= 2 &&
              Math.abs(rect.top + rect.height / 2 - innerHeight / 2) <= 2 &&
              [...node.querySelectorAll("button")]
                .filter((button) => !button.closest(".journeyHouseChoices"))
                .every((button) => {
                  const r = button.getBoundingClientRect();
                  return (
                    r.top >= rect.top &&
                    r.bottom <= rect.bottom &&
                    r.bottom <= innerHeight
                  );
                }) &&
              node.scrollHeight <= node.clientHeight + 1
            );
          }),
        ).toBe(true);
        if (process.env.JOURNEY_CARD_STILLS === "1")
          await page.screenshot({
            path: info.outputPath(`${still}-${width}x${height}.png`),
          });
      }
      if (!fullscreen) await page.setViewportSize(original);
    };
    await fit("path");
    await page.keyboard.press("Escape");
    await expect(modal).toHaveCount(0);
    const reopen = page.getByRole("button", { name: "선택 창 다시 열기" });
    await expect(reopen).toBeFocused();
    await page.setViewportSize({ width: 1280, height: 720 });
    await page
      .getByRole("button", { name: "전체 화면", exact: true })
      .press("Enter");
    await expect(page.locator(".roomStage.immersive")).toHaveCount(1);
    await reopen.press("Enter");
    await fit("path");
    const wheel = page.getByRole("button", {
      name: "회전판 돌리기",
      exact: true,
    });
    await work.press("Enter");
    await wheel.press("Enter");
    const job = page.locator('[data-journey-decision="job"]');
    const options = job.locator(".journeyCareerBack");
    await expect(options).toHaveCount(10);
    await expect(job).toContainText("카드 10장");
    await fit("job");
    await expect(modal.locator(".journeyDecisionReason")).toContainText(
      "필수 정차 · 첫 직업",
    );
    await expect(job.locator('[data-journey-art="card-back"]')).toHaveCount(10);
    await expect(job.locator('[data-journey-art^="job-"]')).toHaveCount(0);
    await expect(job).not.toContainText(/정비사|간판 제작자|430만 원|380만 원/);
    expect([...artRequests].some((u) => u.includes("/job-"))).toBe(false);
    if (process.env.JOURNEY_CARD_STILLS === "1")
      await page.screenshot({
        path: info.outputPath("journey-blind-fan.jpg"),
        type: "jpeg",
      });
    await expect
      .poll(() => snapshot?.table?.journeyCity?.pending?.kind)
      .toBe("job");
    expect(snapshot?.table?.journeyCity?.pending?.options).toEqual([]);
    expect(snapshot?.table?.journeyCity?.players[0].job).toBeUndefined();
    const cardKeys = await options.evaluateAll((cards) =>
      cards.map((card) => (card as HTMLElement).dataset.journeyChoice),
    );
    const points = await options.evaluateAll((cards) =>
      cards.map((card) => {
        const r = card.getBoundingClientRect();
        const hit = document.elementFromPoint(
          r.x + r.width / 2,
          r.y + r.height / 2,
        );
        return { hit: card.contains(hit), width: r.width };
      }),
    );
    expect(points.every((p) => p.hit && p.width >= 44)).toBe(true);
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(options).toHaveCount(10);
    expect(
      await options.evaluateAll((cards) =>
        cards.map((card) => (card as HTMLElement).dataset.journeyChoice),
      ),
    ).toEqual(cardKeys);
    expect([...artRequests].some((u) => u.includes("/job-"))).toBe(false);
    await options.first().focus();
    await options.first().press("ArrowLeft");
    await expect(options.last()).toBeFocused();
    await options.last().press("Enter");

    const reveal = page.locator('[data-journey-decision="job-reveal"]');
    const salary = JOURNEY_JOBS.find((j) => j.id === "signmaker")!.salary;
    await expect(reveal).toContainText("간판 제작자");
    await fit("job-reveal");
    await expect(reveal).toContainText(salary + "만 원");
    await expect(
      reveal.locator('[data-journey-art="job-signmaker"]'),
    ).toHaveCount(1);
    if (await reveal.locator("img").count()) {
      await expect
        .poll(() => [...artRequests].some((u) => u.includes("/job-signmaker-")))
        .toBe(true);
      expect([...artRequests].some((u) => u.includes("/job-mechanic-"))).toBe(
        false,
      );
    }
    if (process.env.JOURNEY_CARD_STILLS === "1")
      await page.screenshot({
        path: info.outputPath("journey-confirmed-career.jpg"),
        type: "jpeg",
      });
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(reveal).toContainText("간판 제작자");
    await expect(job).toHaveCount(0);
    await reveal.getByRole("button", { name: "확인하고 계속" }).press("Enter");
    await work.press("Enter");

    // Fixture advancement to the identical server's next housing stop.
    game!.players[0].position = "J3-C05";
    game!.players[0].cash = 900;
    await expect.poll(() => snapshot?.table?.turn).toBe(1);
    for (const key of ["journeyPath:B", "journeyRoll"]) {
      expect(
        (
          await guest
            .timeout(7000)
            .emitWithAck("request", { kind: "move", rev: snapshot!.rev, key })
        ).error,
      ).toBeUndefined();
    }
    await expect(wheel).toBeEnabled();
    await wheel.press("Enter");
    const house = page.locator('[data-journey-decision="home"]');
    await expect(house).toContainText("내 현금 900만 원");
    await fit("home");
    await expect(house.locator(".journeyHouseFace")).toHaveCount(12);
    await expect(
      house.getByRole("button", { name: "전체 12", exact: true }),
    ).toBeVisible();
    await expect(
      house.getByRole("button", { name: "살 수 있는 집 2", exact: true }),
    ).toBeVisible();
    const gallery = house.getByRole("group", { name: "전체 주택 목록" });
    expect(
      await gallery.evaluate((node) => node.scrollHeight > node.clientHeight),
    ).toBe(true);
    await expect(
      house.getByRole("button", { name: "집을 사지 않기" }),
    ).toBeInViewport();
    // Check the native fullscreen layout too, without resizing or scrolling actions into view.
    for (const [width, height] of [
      [1280, 720],
      [1920, 1080],
    ]) {
      await page.keyboard.press("Escape");
      await page.setViewportSize({ width, height });
      await page
        .getByRole("button", { name: "전체 화면", exact: true })
        .click();
      await expect(page.locator(".roomStage")).toHaveAttribute(
        "data-fullscreen",
        "native",
      );
      await reopen.click();
      await fit("home", "home-fullscreen");
      await page.keyboard.press("Escape");
      await page
        .getByRole("button", { name: "전체 화면 종료", exact: true })
        .click();
      await reopen.click();
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    // Browsing is presentation-only: no purchase or turn mutation until a card is chosen.
    const affordableOnly = house.getByRole("button", {
      name: "살 수 있는 집 2",
      exact: true,
    });
    await affordableOnly.click();
    await expect(affordableOnly).toHaveAttribute("aria-pressed", "true");
    await expect(house.locator(".journeyHouseFace")).toHaveCount(2);
    await expect(
      house.locator('.journeyHouseFace[data-affordable="false"]'),
    ).toHaveCount(0);
    expect(game!.players[0].cash).toBe(900);
    expect(game!.players[0].home).toBeUndefined();
    await fit("home", "home-affordable");
    if (process.env.JOURNEY_CARD_STILLS === "1") {
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.screenshot({
        path: info.outputPath("home-affordable-1280.png"),
      });
    }
    await house.getByRole("button", { name: "전체 12", exact: true }).click();
    await expect(house.locator(".journeyHouseFace")).toHaveCount(12);
    await expect.poll(() => gallery.evaluate((node) => node.scrollTop)).toBe(0);
    const last = house.getByRole("button", {
      name: /온실이 딸린 집 · 현금 부족/,
    });
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    await expect(last).toBeDisabled();
    await expect(
      house.getByRole("button", { name: "집을 사지 않기" }),
    ).toBeInViewport();
    await expect(house).toContainText("사고 남는 돈");
    await expect(
      house.getByRole("button", { name: /강변 연립주택 · 현금 부족/ }),
    ).toBeDisabled();
    await expect(
      house.getByRole("button", { name: "시장 위 옥탑집 사기" }),
    ).toBeEnabled();
    const overlaps = await house
      .locator(".journeyHouseFace")
      .evaluateAll((nodes) =>
        nodes.some((a, i) =>
          nodes
            .slice(i + 1)
            .some(
              (b) =>
                a.getBoundingClientRect().right >
                  b.getBoundingClientRect().left + 1 &&
                a.getBoundingClientRect().left <
                  b.getBoundingClientRect().right - 1 &&
                a.getBoundingClientRect().top <
                  b.getBoundingClientRect().bottom - 1 &&
                a.getBoundingClientRect().bottom >
                  b.getBoundingClientRect().top + 1,
            ),
        ),
      );
    expect(overlaps).toBe(false);
    await gallery.evaluate((node) => {
      node.scrollTop = 0;
    });
    if (process.env.JOURNEY_CARD_STILLS === "1")
      await page.screenshot({
        path: info.outputPath("journey-houses.jpg"),
        type: "jpeg",
      });
    await house
      .getByRole("button", { name: "시장 위 옥탑집 사기" })
      .press("Enter");
    await expect
      .poll(() => snapshot?.table?.journeyCity?.players[0].home?.id)
      .toBe("roof");
    expect(snapshot!.table!.journeyCity!.players[0].cash).toBe(200);
    expect(game!.players[0].debt).toBe(0);
    viewer = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    await viewer.addInitScript(
      ({ url, code, token }) => {
        if (location.origin === url && !sessionStorage.getItem("hanpan.seat"))
          sessionStorage.setItem(
            "hanpan.seat",
            JSON.stringify({ code, token }),
          );
      },
      { url: origin, code: seat.code, token: other.token },
    );
    await viewer.goto(origin + "/?room=" + seat.code, {
      waitUntil: "domcontentloaded",
    });
    const otherView = viewer.getByRole("button", {
      name: "가을 차 보기",
      exact: true,
    });
    await expect(otherView).toContainText("시장 위 옥탑집");
    await expect(otherView).toContainText("200만");
    await expect(otherView).toContainText("간판 제작자");
    await expect(
      viewer.locator("dialog.journeyDecisionModal[open]"),
    ).toHaveCount(0);
    await expect(
      page.locator("dialog.journeyDecisionModal[open]"),
    ).toHaveAttribute("data-journey-prompt", "path");
  } finally {
    await viewer?.close();
    for (const socket of sockets) socket.close();
    server.closeAllConnections();
    await stop();
    start.journey = previous;
  }
});
