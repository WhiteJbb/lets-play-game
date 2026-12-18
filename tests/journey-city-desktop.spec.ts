import {
  expect,
  test,
  type Browser,
  type Locator,
  type Page,
  type TestInfo,
} from "@playwright/test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Journey } from "../server/journey.ts";
import { JourneyCity } from "../server/journey-city.ts";
import { JOURNEY_TEST_EVENTS } from "../shared/journey-content.ts";
import type { Down, Reply, Request, Up } from "../shared/games.ts";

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
});

const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const command = (p: Page, key: string) =>
  p.locator(`[data-journey-choice="${key}"]`);
async function measureControl(p: Page, control: Locator) {
  await expect(control).toBeEnabled();
  const sample = () =>
    control.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const x = box.x + box.width / 2,
        y = box.y + box.height / 2;
      return {
        x,
        y,
        hit: node.contains(document.elementFromPoint(x, y)),
        inBounds:
          box.width >= 44 &&
          box.height >= 40 &&
          box.left >= 0 &&
          box.top >= 0 &&
          box.bottom <= innerHeight &&
          box.right <= innerWidth,
      };
    });
  const before = await sample();
  // Measure layout across separate frames without letting GPU scheduling starve
  // Playwright's internal stability wait. Then send a real browser mouse event.
  await p.waitForTimeout(120);
  const after = await sample();
  expect(before.hit && after.hit && before.inBounds && after.inBounds).toBe(
    true,
  );
  expect(
    Math.hypot(before.x - after.x, before.y - after.y),
  ).toBeLessThanOrEqual(1);
  return after;
}
async function clickMeasured(p: Page, control: Locator) {
  const { x, y } = await measureControl(p, control);
  await p.mouse.click(x, y);
}
const frame = (p: Page) => p.locator(".journeyCityTable");
const city = (p: Page) => p.locator(".journeyCity[data-renderer='three']");
const queue = (faces: number[]) => (min: number, max: number) =>
  min === 1 && max === 11 ? (faces.shift() ?? 9) : min;
const desk = (p: Page, name: string) =>
  p.locator(".journeyPlayers li").filter({
    has: p.getByRole("button", { name: name + " 차 보기", exact: true }),
  });

async function fit(page: Page, players: number) {
  await expect(frame(page)).toBeVisible();
  await expect(page.locator(".journeyPlayers li")).toHaveCount(players);
  await expect(page.locator(".journeyActionBar")).toBeInViewport({
    ratio: 0.97,
  });
  const box = await page.evaluate(() => {
    const rail = document.querySelector(".journeyPlayers ol")!;
    const dock = document.querySelector(".journeyActionBar")!;
    const controls = dock.getBoundingClientRect();
    const luminance = (rgb: string) =>
      (rgb.match(/[\d.]+/g) ?? [])
        .slice(0, 3)
        .map(Number)
        .reduce((total, channel, i) => {
          const s = channel / 255;
          return (
            total +
            [0.2126, 0.7152, 0.0722][i] *
              (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4)
          );
        }, 0);
    const background = luminance(getComputedStyle(dock).backgroundColor);
    const text = Array.from(dock.querySelectorAll("h2, dd")).map((node) => {
      const color = luminance(getComputedStyle(node).color);
      return (
        (Math.max(color, background) + 0.05) /
        (Math.min(color, background) + 0.05)
      );
    });
    return {
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
      viewportWidth: innerWidth,
      viewportHeight: innerHeight,
      controls: controls.bottom + window.scrollY,
      rail: rail.scrollHeight - rail.clientHeight,
      minTextContrast: Math.min(...text),
    };
  });
  expect(box.width).toBeLessThanOrEqual(box.viewportWidth + 1);
  expect(box.height).toBeLessThanOrEqual(box.viewportHeight + 2);
  expect(box.controls).toBeLessThanOrEqual(box.viewportHeight + 1);
  expect(box.rail).toBeLessThanOrEqual(2);
  expect(box.minTextContrast).toBeGreaterThanOrEqual(4.5);
}
const screen = (p: Page, info: TestInfo, name: string) =>
  process.env.JOURNEY_STILLS === "1"
    ? p.screenshot({
        path: info.outputPath(name + ".jpg"),
        type: "jpeg",
        quality: 88,
        timeout: 45000,
        animations: "disabled",
      })
    : Promise.resolve();

async function room(
  browser: Browser,
  a: Page,
  factory: typeof start.journey,
  run: (args: {
    a: Page;
    b: Page;
    extra: (name: string) => Promise<void>;
  }) => Promise<void>,
) {
  const prior = start.journey;
  start.journey = factory;
  const inviteCode = randomBytes(32).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: inviteCode,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address === "object");
  const origin = "http://127.0.0.1:" + address.port;
  const b = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await a.setViewportSize({ width: 1440, height: 900 });
  const sockets: Socket<Down, Up>[] = [];
  const errors: string[] = [];
  a.on("pageerror", (error) => errors.push(error.message));
  b.on("pageerror", (error) => errors.push(error.message));
  async function peer(cookie?: string) {
    const socket: Socket<Down, Up> = io(origin, {
      forceNew: true,
      extraHeaders: cookie ? { Cookie: cookie } : {},
    });
    sockets.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once("connect", () => resolve());
      socket.once("connect_error", reject);
    });
    const request = (message: Request) =>
      new Promise<Reply>((resolve) => socket.emit("request", message, resolve));
    return { socket, request };
  }
  try {
    const registration = await a.request.post(origin + "/api/register", {
      headers: { Origin: origin },
      data: {
        username: "journey_desktop_host",
        password: "Journey test account passphrase",
        inviteCode,
      },
    });
    expect(registration.status()).toBe(201);
    const cookie = registration.headers()["set-cookie"].split(";")[0];
    const eq = cookie.indexOf("=");
    await a
      .context()
      .addCookies([
        { url: origin, name: cookie.slice(0, eq), value: cookie.slice(eq + 1) },
      ]);
    const host = await peer(cookie);
    const hostSeat = await host.request({
      kind: "create",
      game: "journey",
      name: "솔",
    });
    assert(hostSeat.code && hostSeat.token, hostSeat.error);
    const code = hostSeat.code;
    const guest = await peer();
    const guestSeat = await guest.request({ kind: "join", code, name: "별" });
    assert(guestSeat.token, guestSeat.error);
    const extra = async (name: string) => {
      const member = await peer();
      const reply = await member.request({ kind: "join", code, name });
      expect(reply.error).toBeUndefined();
      expect(reply.token).toBeTruthy();
    };
    // These are real server-issued seats. Each browser resumes from the same
    // storage that a normal successful join writes; no fake renderer state.
    await Promise.all([
      a.addInitScript(
        ({ origin, code, token }) => {
          if (
            location.origin === origin &&
            !sessionStorage.getItem("hanpan.seat")
          )
            sessionStorage.setItem(
              "hanpan.seat",
              JSON.stringify({ code, token }),
            );
        },
        { origin, code, token: hostSeat.token },
      ),
      b.addInitScript(
        ({ origin, code, token }) => {
          if (
            location.origin === origin &&
            !sessionStorage.getItem("hanpan.seat")
          )
            sessionStorage.setItem(
              "hanpan.seat",
              JSON.stringify({ code, token }),
            );
        },
        { origin, code, token: guestSeat.token },
      ),
    ]);
    host.socket.close();
    guest.socket.close();
    await b.bringToFront();
    await b.goto(origin + "?room=" + code, { waitUntil: "domcontentloaded" });
    await expect(
      b.getByRole("heading", { name: "인생 여정", exact: true }),
    ).toBeVisible({ timeout: 48000 });
    await a.bringToFront();
    await a.goto(origin + "?room=" + code, { waitUntil: "domcontentloaded" });
    await expect(button(a, "게임 시작")).toBeEnabled({ timeout: 48000 });
    console.log(
      "Journey local friend room: both browser clients resumed verified live seats",
    );
    await run({ a, b, extra });
    expect(errors).toEqual([]);
  } finally {
    start.journey = prior;
    for (const socket of sockets) socket.close();
    await b.close();
    stop();
    server.close();
  }
}

test("Journey PC spinner: a centered real control, confirmed wheel and settle, reliable next turn", async ({
  playwright,
}, info) => {
  test.setTimeout(150000);
  // Isolate a browser for the HUD; separate tests drive the real WebGL car.
  const browser = await playwright.chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--disable-gpu", "--disable-webgl"],
  });
  try {
    const page = await browser.newPage();
    await room(
      browser,
      page,
      (names) =>
        new JourneyCity(names, {
          random: queue([4, 4]),
          events: [],
          starter: true,
          checkpoints: false, // This fixture isolates continuous renderer/spinner behavior.
        }),
      async ({ a, b }) => {
        await Promise.all([
          a.emulateMedia({ reducedMotion: "no-preference" }),
          b.emulateMedia({ reducedMotion: "no-preference" }),
        ]);
        await button(a, "게임 시작").click();
        await measureControl(a, command(a, "journeyPath:A"));
        await command(a, "journeyPath:A").press("Enter");
        const spin = button(a, "회전판 돌리기"),
          peerSpin = button(b, "회전판 돌리기");
        await expect(spin).toBeFocused();
        await expect(spin).toBeEnabled();
        await expect(peerSpin).toHaveCount(0);
        await fit(a, 2);
        await fit(b, 2);
        const center = await spin.evaluate((element) => {
          const box = element.getBoundingClientRect();
          const map = element
            .closest(".journeyMapViewport")!
            .getBoundingClientRect();
          return {
            x: Math.abs(box.x + box.width / 2 - map.x - map.width / 2),
            y: Math.abs(box.y + box.height / 2 - map.y - map.height / 2),
            width: box.width,
            sectors: Array.from(element.querySelectorAll("[data-sector]")).map(
              (wedge) => Number(wedge.getAttribute("data-sector")),
            ),
          };
        });
        expect(center.width).toBeGreaterThanOrEqual(150);
        expect(center.x).toBeLessThanOrEqual(1);
        expect(center.y).toBeLessThanOrEqual(1);
        expect(center.sectors).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
        await expect(
          a.locator(".journeyPocket dl > div:first-child dd"),
        ).toHaveText("2,000만 원");
        await screen(a, info, "journey-pc-wheel-ready-1440");
        await a.evaluate(() => {
          const table = document.querySelector(".journeyCityTable")!;
          const beats: {
            stage: string;
            value: string | null;
            receipt: string | null;
            money: string | null;
            target: string | null;
          }[] = [];
          (window as Window & { journeyBeats?: typeof beats }).journeyBeats =
            beats;
          const probe = () => {
            const stage =
              table.getAttribute("data-journey-presentation") ?? "idle";
            beats.push({
              stage,
              value:
                table.querySelector(".journeySpoolHub b")?.textContent ?? null,
              receipt:
                table.querySelector(".journeyMapReceipt")?.textContent ?? null,
              money:
                table.querySelector(".journeyPocket dl > div:first-child dd")
                  ?.textContent ?? null,
              target:
                table
                  .querySelector<SVGElement>(".journeySpoolDisc")
                  ?.style.getPropertyValue("--spin-destination") ?? null,
            });
          };
          new MutationObserver(probe).observe(table, {
            attributes: true,
            attributeFilter: ["data-journey-presentation"],
          });
        });
        // Actual mouse hit on the ready spinner; the result comes from the real socket.
        await clickMeasured(a, spin);
        await expect(a.locator(".journeyMapReceipt")).toContainText(
          "급여 +400만 원",
        );
        await expect(
          a.locator(".journeyPocket dl > div:first-child dd"),
        ).toHaveText("2,400만 원");
        const beats = await a.evaluate(
          () =>
            (
              window as Window & {
                journeyBeats?: {
                  stage: string;
                  value: string | null;
                  receipt: string | null;
                  money: string | null;
                  target: string | null;
                }[];
              }
            ).journeyBeats,
        );
        expect(beats?.slice(0, 2).map((beat) => beat.stage)).toEqual([
          "spinning",
          "landed",
        ]);
        expect(beats?.at(-1)?.stage).toBe("idle");
        expect(beats?.[0]).toMatchObject({
          value: null,
          receipt: null,
          money: "2,000만 원",
          target: "972deg",
        });
        expect(beats?.[1]).toMatchObject({
          value: "4칸",
          receipt: null,
          money: "2,000만 원",
          target: "972deg",
        });
        const moving = beats?.find((beat) => beat.stage === "moving");
        if (moving)
          expect(moving).toMatchObject({
            value: null,
            receipt: null,
            money: "2,000만 원",
          });
        expect(beats?.at(-1)?.receipt).toContain("급여 +400만 원");
        await expect(spin).toHaveCount(0);
        await expect(a.locator(".journeyMap")).toBeFocused();
        await b.bringToFront();
        await command(b, "journeyPath:B").press("Enter");
        await expect(peerSpin).toBeFocused();
        await expect(peerSpin).toBeEnabled();
        await fit(b, 2);
        await button(b, "빠른 진행").click();
        await expect(button(b, "빠른 진행")).toHaveAttribute(
          "aria-pressed",
          "true",
        );
        await screen(b, info, "journey-pc-wheel-ready-1280");
        await peerSpin.press("Space");
        await expect(b.locator(".journeyMapReceipt")).toContainText("4칸");
        await expect(b.locator(".journeyCityTable")).not.toHaveAttribute(
          "data-journey-presentation",
        );
        await expect(peerSpin).toHaveCount(0);
        await b.reload({ waitUntil: "domcontentloaded" });
        await expect(b.locator(".journeyMapReceipt")).toContainText("4칸", {
          timeout: 45000,
        });
        await expect(b.locator("[data-spinner]:not(button)")).toHaveCount(0);
        await expect(
          b.locator(".journeyPocket dl > div:first-child dd"),
        ).toHaveText("1,300만 원");
      },
    );
  } finally {
    await browser.close();
  }
});

test("Journey v1 comparison: the legacy friend-room board and legacy rules still open", async ({
  page,
  browser,
}, info) => {
  await room(
    browser,
    page,
    (names) => new Journey(names, () => 4),
    async ({ a }) => {
      await button(a, "게임 시작").click();
      await expect(a.locator(".journeyBoard")).toBeVisible();
      await screen(a, info, "legacy-opening-1440");
      await button(a, "게임 방법").click();
      await expect(
        a.getByRole("dialog").getByText(/2–5인 · 이전 규칙/),
      ).toBeVisible();
      await a.keyboard.press("Escape");
      await button(a, "바로 일 시작").click();
      await button(a, "길 룰렛 돌리기").click();
      await expect(
        a.locator(".mileOptions button:enabled").first(),
      ).toBeVisible();
      await screen(a, info, "legacy-first-stop-1440");
    },
  );
});

test("Journey two PC players: real map and keyboard routes, divergent 4 and 9 rolls, private keepsake and reload", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(250000);
  await room(
    browser,
    page,
    (names) =>
      new JourneyCity(names, {
        random: queue([4, 4, 9, 9, 9, 3]),
        events: [],
        starter: true,
        checkpoints: false, // This fixture isolates continuous renderer/spinner behavior.
      }),
    async ({ a, b }) => {
      await button(a, "게임 시작").click();
      await expect(city(a)).toBeVisible({ timeout: 48000 });
      await b.bringToFront();
      await expect(city(b)).toBeVisible({ timeout: 48000 });
      await a.bringToFront();
      await fit(a, 2);
      await fit(b, 2);
      console.log(
        "Journey city rendered and both opening layouts fit 1440×900 / 1280×720",
      );
      await screen(a, info, "city-opening-1440");
      await button(a, "전체 지도").click();
      await expect(frame(a)).toHaveAttribute("data-camera", "overview");
      await a.setViewportSize({ width: 1920, height: 1080 });
      await fit(a, 2);
      await screen(a, info, "city-overview-1920");
      await a.setViewportSize({ width: 1440, height: 900 });
      await button(a, "현재 차례 따라가기").click();
      await button(b, "전체 지도").click();

      const market = command(a, "journeyPath:A");
      const campus = command(a, "journeyPath:B");
      await market.focus();
      await expect(market).toHaveAttribute("data-highlight", "true");
      await a.keyboard.press("ArrowRight");
      await expect(campus).toBeFocused();
      await expect(campus).toHaveAttribute("data-highlight", "true");
      await button(a, "지도 보기").click();
      const route = a.locator(".journeyCity .cityRouteSign[data-branch='A']");
      await expect(route).toBeVisible();
      await route.hover();
      await expect(market).toHaveAttribute("data-highlight", "true");
      await route.click();
      // The opening lane choice and opening spin belong to the same turn.
      await expect(button(a, "회전판 돌리기")).toBeEnabled({ timeout: 12000 });
      await button(a, "회전판 돌리기").click();
      await b.bringToFront();
      await expect(command(b, "journeyPath:B")).toBeEnabled({ timeout: 12000 });
      await expect(desk(b, "솔")).toContainText("2,400만");
      await expect(b.locator(".journeyMapReceipt")).toContainText(
        "급여 +400만 원",
      );
      await command(b, "journeyPath:B").focus();
      await b.keyboard.press("Enter");
      await expect(frame(b)).toHaveAttribute("data-camera", "overview");
      await expect(button(b, "회전판 돌리기")).toBeEnabled({ timeout: 12000 });
      await button(b, "회전판 돌리기").click();
      await a.bringToFront();
      await expect(desk(a, "별")).toContainText("1,300만");
      console.log(
        "Both live browsers observed the separate 4 rolls and the authoritative 2,400 / 1,300 balances",
      );
      await expect(frame(b)).toHaveAttribute("data-camera", "overview");
      await screen(b, info, "city-different-turns-1280");

      await button(a, "내 카드 1장").click();
      const cards = a.getByRole("dialog", { name: "내 카드" });
      await expect(
        cards.getByRole("heading", { name: "첫 월급" }),
      ).toBeVisible();
      await screen(a, info, "city-card-album-1440");
      await a.keyboard.press("Escape");
      await expect(button(a, "내 카드 1장")).toBeFocused();
      await b.bringToFront();
      await button(b, "내 카드 0장").click();
      await expect(
        b.getByRole("dialog", { name: "내 카드" }).getByText("첫 월급"),
      ).toHaveCount(0);
      await b.keyboard.press("Escape");
      console.log(
        "Both browser card vaults opened; visible first paycheck stayed private",
      );
      await a.bringToFront();
      await button(a, "회전판 돌리기").click();
      await expect(frame(a)).toHaveAttribute("data-journey-phase", "job");
      await expect(desk(b, "솔")).toContainText("2,800만");
      await expect(a.locator(".journeyNow")).toContainText("J1-C06");
      await a.locator(".journeyCareerBack:enabled").first().click();
      await button(a, "확인하고 계속").click();
      await expect(command(a, "journeyPath:A")).toBeEnabled();
      await screen(a, info, "city-first-merge-1440");
      await clickMeasured(a, command(a, "journeyPath:A"));
      await b.bringToFront();
      await expect(button(b, "회전판 돌리기")).toBeEnabled({ timeout: 12000 });
      console.log(
        "Measured stable first-plaza fork bounds/hit target and activated it via the real mouse",
      );
      await button(b, "회전판 돌리기").press("Enter");
      await expect(desk(b, "별")).toContainText("1,300만");
      await a.bringToFront();
      await button(a, "회전판 돌리기").press("Enter");
      await b.bringToFront();
      await button(b, "회전판 돌리기").press("Enter");
      await expect(b.locator(".journeyNow")).toContainText("J1-C06");
      await expect(frame(b)).toHaveAttribute("data-journey-phase", "job");
      await expect(desk(b, "별")).toContainText("1,300만");
      console.log(
        "Both live players reached the first plaza at the authoritative 9 and 9+3 stops",
      );

      // The normal socket bootstrap yields to the browser's first paint. Keep
      // the reloading page foregrounded, as a player who hits refresh would.
      const ownerVault = a.getByRole("button", { name: /^내 카드 \d+장$/ });
      const countBefore = await ownerVault.textContent();
      await a.bringToFront();
      await a.reload({ waitUntil: "domcontentloaded" });
      await expect(frame(a)).toBeVisible({ timeout: 48000 });
      await expect(ownerVault).toHaveText(countBefore!, { timeout: 12000 });
      await ownerVault.click();
      await a
        .getByRole("dialog", { name: "내 카드" })
        .getByRole("button", { name: /첫 월급/ })
        .click();
      await expect(
        a.getByRole("heading", { name: "첫 월급", exact: true }),
      ).toBeVisible();
    },
  );
});

test("Journey six-seat friend room fits both desktop resolutions from real browser pages", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(250000);
  let instance: JourneyCity | undefined;
  await room(
    browser,
    page,
    (names) => {
      instance = new JourneyCity(names, {
        random: queue([7]),
        events: JOURNEY_TEST_EVENTS,
        starter: true,
        checkpoints: false, // This fixture isolates continuous renderer/spinner behavior.
      });
      return instance;
    },
    async ({ a, b, extra }) => {
      for (const name of ["연우", "민트", "도하", "유자"]) await extra(name);
      await button(a, "게임 시작").click();
      await expect(city(a)).toBeVisible({ timeout: 48000 });
      await b.bringToFront();
      await expect(city(b)).toBeVisible({ timeout: 48000 });
      await a.bringToFront();
      await fit(a, 6);
      await fit(b, 6);
      await expect(city(a).locator("canvas")).toHaveAttribute(
        "data-car-count",
        "6",
      );
      await expect(city(b).locator("canvas")).toHaveAttribute(
        "data-car-count",
        "6",
      );
      await screen(b, info, "city-six-cars-at-station-1280");
      assert(instance);
    },
  );
});

test("Journey PC family park uses the actual engine and scene for 2 → 3 → 5 riders", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(250000);
  await room(
    browser,
    page,
    (names) => {
      const g = new JourneyCity(names, {
        random: queue([7]),
        events: [],
        starter: true,
        checkpoints: false, // This fixture isolates continuous renderer/spinner behavior.
      });
      // Reach the landmark fixture without replaying four districts on every browser test.
      Object.assign(g, { pending: undefined });
      g.players[0].position = "J3-C06";
      g.players[0].branchHistory.push({ segment: 4, lane: "B" });
      g.players[0].passengers.push({
        id: "J-test-spouse",
        role: "spouse",
        seat: 1,
        eventId: "J3-B03",
      });
      return g;
    },
    async ({ a, b }) => {
      await button(a, "게임 시작").click();
      await expect(city(a)).toBeVisible({ timeout: 48000 });
      await b.bringToFront();
      await expect(city(b)).toBeVisible({ timeout: 48000 });
      await a.bringToFront();
      await a.emulateMedia({ reducedMotion: "no-preference" });
      await b.emulateMedia({ reducedMotion: "no-preference" });
      await button(a, "솔 차 보기").click();
      await button(b, "솔 차 보기").click();
      const count = async (p: Page, n: number) => {
        // Headless Chromium throttles requestAnimationFrame in its inactive tab.
        await p.bringToFront();
        const pin = p.getByRole("button", {
          name: "솔 자동차 · 탑승객 " + n + "명",
        });
        await expect(city(p).locator("canvas")).toHaveAttribute(
          "data-rosters",
          new RegExp("(^|,)0:" + n + "/" + (n > 4 ? 6 : 4) + "($|,)"),
          { timeout: 18000 },
        );
        await expect(pin).toBeVisible({ timeout: 18000 });
        return pin;
      };
      await count(a, 2);
      await b.bringToFront();
      await (await count(b, 2)).click();
      const guestLog = b.getByRole("dialog", { name: "탑승 기록" });
      await expect(
        guestLog.locator('.journeyVaultSeats li:not([data-role="empty"])'),
      ).toHaveCount(2);
      console.log(
        "Both canvases show two riders; the guest opened the real car manifest",
      );
      if (process.env.JOURNEY_STILLS === "1") {
        await expect(
          guestLog.getByRole("img", { name: "현재 탑승객 모습" }),
        ).toBeVisible({ timeout: 15000 });
        await screen(b, info, "family-before-2-1280");
      }
      await b.keyboard.press("Escape");

      await a.bringToFront();
      await button(a, "회전판 돌리기").click();
      await expect(command(a, "journeyPick:welcome")).toBeEnabled({
        timeout: 12000,
      });
      await count(a, 3);
      await count(b, 3);
      console.log(
        "Both canvases show three riders; following the same district's car recentered it",
      );
      await expect(command(b, "journeyPick:welcome")).toHaveCount(0);
      await a.bringToFront();
      if (process.env.JOURNEY_STILLS === "1") {
        await button(a, "탑승 기록").click();
        const ownLog = a.getByRole("dialog", { name: "탑승 기록" });
        await expect(
          ownLog.locator('.journeyVaultSeats li[data-role="child"]'),
        ).toHaveCount(1);
        await screen(a, info, "family-exact-stop-3-1440");
        await a.keyboard.press("Escape");
      }
      const acceptTwins = command(a, "journeyPick:welcome");
      await measureControl(a, acceptTwins);
      await acceptTwins.focus();
      await a.keyboard.press("Enter");
      await count(a, 5);
      await b.bringToFront();
      await (await count(b, 5)).press("Enter");
      await expect(guestLog.locator(".journeyVaultSeats li")).toHaveCount(6);
      await expect(
        guestLog.locator('.journeyVaultSeats li[data-role="child"]'),
      ).toHaveCount(3);
      console.log(
        "Both real WebGL cars carried 2 → 3 → 5 people and changed to six seats",
      );
      await b.bringToFront();
      await b.reload({ waitUntil: "domcontentloaded" });
      await expect(city(b)).toBeVisible({ timeout: 48000 });
      await button(b, "솔 차 보기").click();
      await b.bringToFront();
      await (await count(b, 5)).press("Enter");
      await expect(
        guestLog.locator('.journeyVaultSeats li[data-role="child"]'),
      ).toHaveCount(3);
      const photo = guestLog.getByRole("img", { name: "현재 탑승객 모습" });
      await expect(photo).toBeVisible({ timeout: 15000 });
      await expect
        .poll(() => photo.evaluate((e) => (e as HTMLImageElement).naturalWidth))
        .toBe(280);
      console.log(
        "The reconnected guest's six-seat family portrait decoded at its actual 280px width",
      );
      await screen(b, info, "family-after-5-and-six-seat-1280");
    },
  );
});
