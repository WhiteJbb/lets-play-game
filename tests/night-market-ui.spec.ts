import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { io, type Socket } from "socket.io-client";
import type { Down, Reply, Up } from "../shared/games.ts";
import { createApp } from "../server/app.ts";
import { NightMarket, nightChange } from "../server/night-market.ts";
import { start } from "../server/engine.ts";

test.use({
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args:
      process.env.NIGHT_ALL_2D === "1"
        ? ["--no-sandbox", "--disable-webgl", "--disable-gpu"]
        : [
            "--enable-webgl",
            "--use-gl=angle",
            "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader",
          ],
  },
});

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const command = (page: Page, stem: string) =>
  page.locator('[data-market-choice="' + stem + '"]');
const cash = (page: Page) =>
  page.locator(".nightWalletBalance [data-night-cash]");
const HUD = (page: Page) => page.locator(".nightMarketTable");
async function captures(page: Page, info: TestInfo, file: string) {
  const capture = process.env.NIGHT_CAPTURE;
  if (!capture || (capture !== "1" && !capture.split(",").includes(file)))
    return;
  try {
    await page.screenshot({
      path: info.outputPath(file + ".jpg"),
      timeout: 12000,
      type: "jpeg",
      quality: 84,
    });
  } catch (error) {
    // Evidence capture is opt-in. A slow software GL readback must not stop
    // the subsequent authoritative wallet, title and viewport assertions.
    console.warn(
      "World Trip still not captured (" + file + "):",
      String(error),
    );
  }
}
async function contrastAudit(page: Page) {
  const measurements = await HUD(page).evaluate((root) => {
    const selections = [
      ".nightWalletBalance > strong",
      ".nightWalletTopline > span",
      ".nightNoteCount b",
      ".nightNotePrint b",
      ".nightPlayerRail > header strong",
      ".nightSeatName strong",
      ".nightSeatCash",
      ".nightCommandTitle",
      ".nightFlowHeading",
      ".nightPhaseHint",
      ".nightCommands .nightPrimary",
    ];
    const rgba = (color: string) => color.match(/[\d.]+/g)?.map(Number);
    const light = (rgb: number[]) =>
      rgb.slice(0, 3).reduce((sum, raw, channel) => {
        const v = raw / 255;
        return (
          sum +
          (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) *
            [0.2126, 0.7152, 0.0722][channel]
        );
      }, 0);
    return selections.flatMap((sel) =>
      Array.from(root.querySelectorAll<HTMLElement>(sel)).map((node) => {
        let layer: HTMLElement | null = node;
        const layers: number[][] = [];
        for (; layer; layer = layer.parentElement) {
          const candidate = rgba(getComputedStyle(layer).backgroundColor);
          if (!candidate || candidate[3] === 0) continue;
          layers.push(candidate);
          if (candidate[3] === undefined || candidate[3] === 1) break;
        }
        // The shared current-seat marker uses a translucent overlay. Contrast
        // is against the composited panel, not its unblended RGB channels.
        const bg = layers.reduceRight((below, over) =>
          over.slice(0, 3).map((channel, i) => channel * (over[3] ?? 1) + below[i] * (1 - (over[3] ?? 1))),
          [255, 255, 255]
        );
        const fg = rgba(getComputedStyle(node).color);
        const contrast =
          fg && bg
            ? (Math.max(light(fg), light(bg)) + 0.05) /
              (Math.min(light(fg), light(bg)) + 0.05)
            : 0;
        return {
          sel,
          contrast,
          font: Number.parseFloat(getComputedStyle(node).fontSize),
          height: node.getBoundingClientRect().height,
        };
      }),
    );
  });
  expect(measurements.length).toBeGreaterThan(10);
  for (const item of measurements) {
    expect(item.contrast, item.sel).toBeGreaterThanOrEqual(4.5);
    if (item.sel === ".nightWalletBalance > strong")
      expect(item.font).toBeGreaterThanOrEqual(24);
    if (item.sel === ".nightCommands .nightPrimary")
      expect(item.height).toBeGreaterThanOrEqual(44);
  }
  console.log(
    "World HUD opaque typography min contrast:",
    Math.min(...measurements.map((m) => m.contrast)).toFixed(2),
  );
}

async function clipMetrics(page: Page, width: number, height: number) {
  await expect(page.locator(".nightWallet")).toBeInViewport({ ratio: 0.98 });
  await expect(page.locator(".nightCommandDock")).toBeInViewport({
    ratio: 0.98,
  });
  const metrics = await HUD(page).evaluate((n) => ({
    tableWidth: n.getBoundingClientRect().width,
    visibleBoard: n.querySelector(".nightMarketMap")?.getBoundingClientRect()
      .width,
    extent: document.documentElement.scrollHeight,
    scroll: document.documentElement.scrollWidth,
  }));
  // Compare to the actual table, not unused margins beyond its desktop max-width.
  expect(metrics.visibleBoard).toBeGreaterThan(metrics.tableWidth * 0.75);
  expect(metrics.extent).toBeLessThanOrEqual(height + 1);
  expect(metrics.scroll).toBeLessThanOrEqual(width);
  console.log("Night board at " + width + "×" + height, metrics);
}

test("Night Market production friend room: physical wallet, distinct Seoul cues and PC viewport", async ({
  browser,
  page: host,
}, info) => {
  test.setTimeout(320000);
  const prior = start["world-trip"];
  const airportOnly = process.env.NIGHT_AIRPORT_ONLY === "1";
  const poorDeed = process.env.NIGHT_POOR_DEED === "1";
  const diceQueue = [1, 1, 2, 2, 1, 1, 6, 6, 6, 6];
  start["world-trip"] = (names) => {
    const g = new NightMarket(names, { die: () => diceQueue.shift() ?? 1 });
    if (airportOnly) g.positions[0] = 30;
    if (poorDeed) { g.wallets[0] = 500000; g.bills[0] = nightChange(500000); }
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
  const ad = server.address();
  if (!ad || typeof ad === "string") throw Error("No test server");
  const origin = "http://127.0.0.1:" + ad.port;
  const guest = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    reducedMotion: "no-preference",
  });
  const hostFallback = process.env.NIGHT_ALL_2D === "1";
  const guestFallback = hostFallback || process.env.NIGHT_GUEST_2D === "1";
  const disableGL = (page: Page) =>
    page.addInitScript(() => {
      const normal = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (
        this: HTMLCanvasElement,
        type: string,
        options?: unknown,
      ) {
        return /webgl/.test(type)
          ? null
          : Reflect.apply(normal, this, [type, options]);
      } as typeof normal;
    });
  if (hostFallback) await disableGL(host);
  if (guestFallback) await disableGL(guest);
  const seen = async (page: Page) =>
    page.evaluate(
      () =>
        (
          (window as unknown as { nightFx: Set<string> }).nightFx ??
          new Set<string>()
        ).size,
    );
  const registerObserver = async (page: Page) => {
    await page.addInitScript(() => {
      const scope = window as unknown as {
        nightFx: Set<string>;
        nightNoteFx: Map<number, number[]>;
        nightBeats: { phase: string; time: number }[];
      };
      scope.nightFx = new Set();
      scope.nightNoteFx = new Map();
      scope.nightBeats = [];
      const collect = () => {
        const phase =
          document.querySelector<HTMLElement>(".nightWorld")?.dataset
            .worldMotion;
        if (phase && scope.nightBeats.at(-1)?.phase !== phase)
          scope.nightBeats.push({ phase, time: Math.round(performance.now()) });
        for (const node of document.querySelectorAll<HTMLElement>(
          "[data-money-id]",
        )) {
          scope.nightNoteFx.set(
            Number(node.dataset.moneyAmount),
            [...node.querySelectorAll<HTMLElement>("[data-denomination]")].map(
              (n) => Number(n.dataset.denomination),
            ),
          );
          scope.nightFx.add(
            node.dataset.moneyId +
              ":" +
              node.dataset.moneyFrom +
              ":" +
              node.dataset.moneyTo +
              ":" +
              node.dataset.moneyAmount,
          );
        }
      };
      new MutationObserver(collect).observe(document, {
        childList: true,
        subtree: true,
        attributeFilter: ["data-world-motion"],
      });
    });
  };
  const art = new Map<Page, string[]>();
  try {
    for (const page of [host, guest]) {
      const files: string[] = [];
      art.set(page, files);
      page.on("request", (request) => {
        const path = new URL(request.url()).pathname;
        if (/\/assets\/(?:city-|world-marks)/.test(path) && path.endsWith(".webp")) files.push(path);
      });
      page.on("pageerror", (err) =>
        console.error("World Trip browser:", err.message),
      );
      page.on("requestfailed", (request) =>
        console.error(
          "World Trip request:",
          new URL(request.url()).pathname,
          request.failure()?.errorText,
        ),
      );
    }
    await Promise.all([registerObserver(host), registerObserver(guest)]);
    await host.setViewportSize({ width: 1440, height: 900 });
    await host.emulateMedia({ reducedMotion: "no-preference" });
    await expect(
      (
        await host.request.post(origin + "/api/register", {
          headers: { Origin: origin },
          data: {
            username: "night_ui_host",
            password: "local test passphrase only",
            inviteCode,
          },
        })
      ).status(),
    ).toBe(201);
    const seeded = process.env.NIGHT_SEEDED === "1";
    let code: string;
    if (seeded) {
      const auth = (await host.context().cookies(origin))
        .map((c) => c.name + "=" + c.value)
        .join("; ");
      const seed: Socket<Down, Up> = io(origin, {
        forceNew: true,
        transports: ["websocket"],
        reconnection: false,
        extraHeaders: { Origin: origin, Cookie: auth },
      });
      try {
        const issued = await seed.timeout(7000).emitWithAck("request", {
          kind: "create",
          game: "world-trip",
          name: "민트",
        });
        expect(issued.error).toBeUndefined();
        expect(issued.code).toBeTruthy();
        expect(issued.token).toBeTruthy();
        code = issued.code!;
        await host.addInitScript(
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
          { url: origin, code, token: issued.token },
        );
      } finally {
        seed.close();
      }
    } else {
      await host.bringToFront();
      await host.goto(origin, { waitUntil: "domcontentloaded" });
      await button(host, "세계일주 2–5인").click();
      await host
        .getByRole("dialog", { name: "세계일주" })
        .getByRole("button", { name: "게임 방법" })
        .click();
      const guide = host.getByRole("dialog", { name: "세계일주" }).last();
      await expect(guide).toContainText("시작 현금 6,000,000원");
      await expect(guide).toContainText("통행료 440,000원");
      await host.keyboard.press("Escape");
      await host
        .getByRole("dialog", { name: "세계일주" })
        .getByLabel("닉네임")
        .fill("민트");
      await button(host, "방 만들기").click();
      const inviter = host.locator(".copy b");
      await expect(inviter).toHaveText(/^[A-Z2-9]{6}$/);
      code = (await inviter.textContent())!.trim();
      await expect(host).toHaveURL(origin + "/?room=" + code);
    }
    const link = origin + "/?room=" + code;
    // Use a real guest seat from the same Socket.IO room, then let the
    // independent browser resume it normally. This scenario is the game
    // contract; general lobby/invite flows have their own browser tests.
    const guestSocket: Socket<Down, Up> = io(origin, {
      forceNew: true,
      transports: ["websocket"],
      reconnection: false,
    });
    try {
      await new Promise<void>((resolve, reject) => {
        guestSocket.once("connect", () => resolve());
        guestSocket.once("connect_error", reject);
      });
      const issued = await new Promise<Reply>((resolve, reject) =>
        guestSocket
          .timeout(6000)
          .emit(
            "request",
            { kind: "join", code: code!, name: "망고" },
            (error, reply) => (error ? reject(error) : resolve(reply)),
          ),
      );
      expect(issued.error).toBeUndefined();
      expect(issued.token).toBeTruthy();
      await guest.addInitScript(
        ({ code, token, url }) => {
          if (location.origin !== url || sessionStorage.getItem("hanpan.seat"))
            return;
          sessionStorage.setItem(
            "hanpan.seat",
            JSON.stringify({ code, token }),
          );
        },
        { code, token: issued.token, url: origin },
      );
    } finally {
      guestSocket.close();
    }
    if (seeded) await host.goto(link, { waitUntil: "domcontentloaded" });
    await guest.bringToFront();
    await guest.goto(link, { waitUntil: "domcontentloaded" });
    await expect(guest.getByRole("heading", { name: "세계일주" })).toBeVisible({
      timeout: 42000,
    });
    await host.bringToFront();
    await expect(host.getByText("망고", { exact: true })).toBeVisible();
    console.log(
      "Both browsers resumed independent seats in the World Trip room.",
    );
    await button(host, "게임 시작").click();
    await expect(HUD(host)).toBeVisible({ timeout: 30000 });
    await expect(HUD(guest)).toBeVisible({ timeout: 30000 });
    for (const page of [host, guest]) {
      await page.bringToFront();
      const isFlat = page === host ? hostFallback : guestFallback;
      const scene = page.locator(
        `.nightWorld[data-market-3d="${isFlat ? "fallback" : "three"}"]`,
      );
      await expect(scene).toBeVisible({ timeout: 45000 });
      if (!isFlat)
        await expect(
          scene.locator("[data-night-render-ready=true]"),
        ).toBeVisible({ timeout: 45000 });
      await expect(scene.locator("[data-market-world-tile]")).toHaveCount(32);
    }
    await host.bringToFront();
    console.log(
      hostFallback
        ? "Both interactive DOM fallback boards opened."
        : guestFallback
          ? "WebGL host and interactive DOM fallback guest opened."
          : "Both real WebGL boards opened.",
    );
    if (poorDeed) {
      await expect(cash(host)).toHaveText("500,000원");
      await command(host, "roll").press("Enter");
      const dialog = host.getByRole("dialog", {name:"서울 토지 매입"});
      await expect(dialog).toContainText("700,000원이 부족해 이번에는 살 수 없어요.");
      await expect(command(host,"marketBuy")).toHaveCount(0);
      await expect(command(guest,"marketBuy")).toHaveCount(0);
      await expect(guest.locator(".nightCommandTitle")).toHaveText("서울 토지 매입 결정 중");
      await command(host,"marketSkip").press("Enter");
      await expect(command(guest,"roll")).toBeEnabled();
      await expect(cash(host)).toHaveText("500,000원");
      await expect(guest.locator('[data-market-world-tile="2"]')).toHaveAttribute("data-market-owner","none");
      return;
    }
    await expect(host.getByRole("region", {name:"여행 안내"})).toContainText("도시를 누르면 땅값과 통행료");
    await expect(cash(host)).toHaveText("6,000,000원");
    if (!hostFallback && process.env.NIGHT_PRINT_ONLY === "1") {
      const stage = host.locator(".nightWorld");
      await expect(stage.locator("canvas")).toHaveAttribute("data-city-prints", "20");
      await expect(stage.locator("[data-city-art=true]")).toHaveCount(20);
      const allInks = () => stage.locator(".nightWorldTileName").evaluateAll((nodes) =>
        nodes.filter((node) => getComputedStyle(node).opacity === "1").length,
      );
      expect(await allInks()).toBe(32);
      const plain = stage.locator('[data-market-world-tile="2"]');
      expect(await plain.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
      await button(host, "측면 보기").press("Enter");
      await expect(stage).toHaveAttribute("data-market-camera", "side");
      expect(await allInks()).toBeLessThanOrEqual(4);
      expect(await allInks()).toBeGreaterThan(0);
      await expect(plain).toHaveAccessibleName(/서울/);
      const before = stage.locator('[data-market-world-tile="1"]');
      await before.focus();
      await host.keyboard.press("Tab");
      await expect(plain).toBeFocused();
      expect(await plain.locator(".nightWorldTileName").evaluate((n) => getComputedStyle(n).opacity)).toBe("1");
      await captures(host, info, "world-native-side-print");
      await button(host, "기본 시점").press("Enter");
      await expect(stage).toHaveAttribute("data-market-camera", "main");
      await captures(host, info, "world-native-front-print");
      return;
    }
    await expect(
      host.locator("[data-market-seat][data-you=true] .nightSeatName b"),
    ).toHaveText("나");
    const artwork = host.locator(".nightWallet img.nightNoteArtwork");
    await expect(artwork).toHaveCount(5);
    await expect
      .poll(() =>
        artwork.evaluateAll((nodes) =>
          nodes.every(
            (n) =>
              n instanceof HTMLImageElement &&
              n.complete &&
              n.naturalWidth >= 300,
          ),
        ),
      )
      .toBe(true);
    const sources = await artwork.evaluateAll((nodes) =>
      nodes.map((n) => (n as HTMLImageElement).currentSrc),
    );
    expect(new Set(sources).size).toBe(5);
    const counts = host.locator(".nightWallet .nightNoteWell");
    expect(
      await counts.evaluateAll((nodes) =>
        nodes.map((n) => Number(n.getAttribute("data-count"))),
      ),
    ).toEqual([5, 3, 8, 2, 4]);
    await clipMetrics(host, 1440, 900);
    await clipMetrics(guest, 1280, 720);
    await contrastAudit(host);
    await contrastAudit(guest);
    const cast = command(host, "roll");
    expect(await cast.evaluate((b) => {
      const a = b.getBoundingClientRect(), map = b.closest(".nightMarketMap")!.getBoundingClientRect();
      return Math.hypot(a.x + a.width / 2 - (map.x + map.width / 2), a.y + a.height / 2 - (map.y + map.height / 2));
    })).toBeLessThan(2);
    await expect(command(guest, "roll")).toHaveCount(0);
    await expect(cast).toBeInViewport({ ratio: .99 });
    expect(new Set(art.get(host)?.filter((path) => /city-tiles-atlas|world-marks/.test(path))).size).toBe(2);
    expect(art.get(host)?.filter((path) => !/city-tiles-atlas|world-marks/.test(path))).toHaveLength(0);
    const printed = host.locator(".nightWorld [data-city-art=true]");
    await expect(printed).toHaveCount(20);
    const noteWidth = await host.locator(".nightWallet .nightNote").first().evaluate((n) => n.getBoundingClientRect().width);
    // The ledger shows compact note thumbnails; opening the wallet retains
    // full-size denomination art for inspection.
    expect(noteWidth).toBeGreaterThanOrEqual(40);
    await button(host, "지갑 펼치기").click();
    const walletNotes = host.getByRole("dialog", {name:"내 지갑"}).locator(".nightNote");
    expect(await walletNotes.first().evaluate(n => n.getBoundingClientRect().width)).toBeGreaterThanOrEqual(78);
    await host.keyboard.press("Escape");
    if (!airportOnly) await captures(host, info, "world-1-centre-roll");
    await cast.press("Enter");
    if (airportOnly) {
      for (const page of [host, guest]) {
        const receipt = page.locator("[data-airport-receipt]");
        await expect(receipt).toContainText("출발 공항 보너스");
        await expect(receipt).toContainText("+1,200,000원");
        await expect.poll(() => page.evaluate(() => [...(window as unknown as {nightFx: Set<string>}).nightFx].filter((x) => x.endsWith(":bank:0:1200000")).length)).toBe(1);
      }
      await expect(cash(host)).toHaveText("7,200,000원");
      await expect(guest.locator('[data-market-seat="0"]')).toContainText("7,200,000원");
      await captures(host, info, "world-airport-actual");
      await host.reload({waitUntil:"domcontentloaded"});
      await expect(cash(host)).toHaveText("7,200,000원");
      await expect(host.locator("[data-airport-receipt]")).toHaveCount(0);
      expect(await seen(host)).toBe(0);
      return;
    }
    await expect(HUD(host)).toHaveAttribute("data-night-phase", "purchase");
    await expect(host.locator(".nightCommandInfo")).toContainText("서울");
    await expect(host.locator(".nightCommandDock")).toHaveAttribute(
      "data-presentation",
      "ready",
    );
    await expect(host.locator(".nightDiceReceipt")).toHaveAttribute(
      "data-dice-total",
      "2",
    );
    if (hostFallback && process.env.NIGHT_HUD_STILL === "1") {
      await captures(host, info, "world-trip-wallet-and-landing-2d");
      return;
    }
    if (!hostFallback)
      console.log(
        "World Trip real WebGL first roll phases:",
        await host.evaluate(() =>
          (
            window as typeof window & {
              nightBeats: { phase: string; time: number }[];
            }
          ).nightBeats.map(({ phase, time }, _, samples) => ({
            phase,
            ms: time - (samples[1]?.time ?? time),
          })),
        ),
      );
    const seoul = host.getByRole("dialog", { name: "서울 토지 매입" });
    await expect(seoul).toBeVisible();
    await expect(guest.getByRole("dialog", { name: "서울 토지 매입" })).toHaveCount(0);
    await expect(seoul).toContainText("1,200,000원");
    await expect(seoul).toContainText("4,800,000원");
    await expect(seoul.getByRole("list", {name:"도시 개발 단계"})).toHaveText(/토지 · 이번.*저층 건물.*호텔.*랜드마크/);
    await expect(guest.locator(".nightCommandTitle")).toHaveText("서울 토지 매입 결정 중");
    await expect(seoul.locator("h2")).toBeFocused();
    await expect.poll(() => seoul.locator("img").evaluate((node: HTMLImageElement) => node.complete && node.naturalWidth)).toBe(512);
    expect(art.get(host)?.filter((path) => !/city-tiles-atlas|world-marks/.test(path))).toEqual([expect.stringMatching(/city-seoul/)]);
    await captures(host, info, "world-2-seoul-deed");
    await host.keyboard.press("Escape");
    await expect(seoul).toHaveCount(0);
    await expect(cash(host)).toHaveText("6,000,000원");
    const reopen = button(host, "서울 증서 열기");
    await expect(reopen).toBeFocused();
    await reopen.press("Enter");
    await expect(command(host, "marketBuy")).toBeInViewport({ratio: .99});
    await command(host, "marketBuy").press("Enter");
    await expect(cash(host)).toHaveAttribute("data-night-cash", "4800000");
    await expect(guest.locator('[data-market-seat="0"]')).toContainText(
      "4,800,000원",
    );
    await expect
      .poll(() =>
        host.evaluate(() =>
          [...(window as unknown as { nightFx: Set<string> }).nightFx].some(
            (x) => x.endsWith(":0:bank:1200000"),
          ),
        ),
      )
      .toBe(true);
    expect(
      await host.evaluate(() =>
        (
          window as unknown as { nightNoteFx: Map<number, number[]> }
        ).nightNoteFx.get(1200000),
      ),
    ).toEqual([1000000, 100000, 100000]);
    await expect(guest.locator('[data-market-world-tile="2"]')).toHaveAttribute(
      "data-market-level",
      "0",
    );
    await expect(command(host, "marketBuild")).toHaveCount(0);
    await expect(guest.locator('[data-market-world-tile="2"]')).toHaveAttribute("data-city-art", "true");
    await button(host, "내 도시 증서 1장").click();
    const deeds = host.getByRole("dialog", { name: "내 도시 증서" });
    await expect(deeds.getByText("서울", { exact: true })).toBeVisible();
    await expect(deeds).toContainText("빈 부지");
    await host.keyboard.press("Escape");
    await host.bringToFront();
    await host.reload({ waitUntil: "domcontentloaded" });
    await expect(cash(host)).toHaveAttribute("data-night-cash", "4800000", {
      timeout: 42000,
    });
    expect(await seen(host)).toBe(0);
    console.log(
      "Seoul land bought with exact visible denominations; browser resumed the same deed and total without replay.",
    );

    await command(guest, "roll").click();
    await command(guest, "marketSkip").click();
    await host.bringToFront();
    await command(host, "roll").click();
    if (!hostFallback && process.env.NIGHT_BEATS_ONLY === "1") {
      const world = host.locator(".nightWorld");
      const skip = button(host, "연출 건너뛰기");
      await expect(world).toHaveAttribute("data-world-motion", /dice|windup/);
      await skip.press("Enter");
      await expect(world).toHaveAttribute("data-world-motion", "ready");
      await expect(
        world.locator('[data-market-world-tile="4"]'),
      ).toHaveAttribute("aria-label", /도착: .*민트/);
      await expect(command(host, "marketSkip")).toBeEnabled();
      console.log(
        "World Trip real keyboard skip preserved authoritative tile 4 and restored available action.",
      );
    }
    if (!hostFallback && process.env.NIGHT_BEATS_ONLY === "1") {
      await captures(host, info, "world-trip-first-turn-1440");
      return;
    }
    await command(host, "marketSkip").click();
    await command(guest, "roll").click();
    await command(guest, "marketCruise:6").click();
    const flight = host.getByLabel("도착할 내 도시");
    await expect(flight).toBeEnabled();
    await flight.selectOption(
      await flight
        .locator("option")
        .evaluateAll(
          (nodes) =>
            (nodes as HTMLOptionElement[]).find((o) =>
              o.value.startsWith("marketFlight:2@"),
            )!.value,
        ),
    );
    await command(host, "marketFlight:2").click();
    await expect(host.locator(".nightCommandInfo")).toContainText(
      "한옥 중정 빌라",
    );
    await expect(host.locator(".nightCommandInfo")).toContainText("440,000원");
    await expect(host.locator(".nightCommandInfo")).toContainText(
      "4,300,000원",
    );
    const preview = host.locator("[data-market-construction-preview]");
    if (!hostFallback)
      await expect(preview).toHaveText(/다음 건물 견본.*한옥 중정 빌라/);
    await expect(
      guest.locator("[data-market-construction-preview]"),
    ).toHaveCount(0);
    await expect(host.locator('[data-market-world-tile="2"]')).toHaveAttribute(
      "data-market-level",
      "0",
    );
    if (!hostFallback) {
      await button(host, "지도에서 견본 보기").click();
      await button(host, "견본 접기").click();
      await expect(preview).toHaveCount(0);
      await button(host, "다음 건물 보기").click();
      await expect(preview).toBeVisible();
      await button(host, "서울 증서 열기").press("Enter");
      console.log(
        "Only the owner previewed the exact next tier, without advancing the actual empty lot.",
      );
    }
    const buildDeed = host.getByRole("dialog", {name:"서울 건설"});
    await expect(buildDeed).toContainText("건설 후 통행료");
    await expect(buildDeed).toContainText("현재 240,000원 → 440,000원");
    await expect(buildDeed.getByRole("list", {name:"도시 개발 단계"})).toHaveText(/토지 · 현재.*저층 건물 · 이번/);
    await expect(guest.locator(".nightCommandTitle")).toHaveText("서울 건설 결정 중");
    await command(host, "marketBuild").press("Enter");
    await expect(guest.locator('[data-market-world-tile="2"]')).not.toHaveAttribute("data-city-art", "true");
    await expect(preview).toHaveCount(0);
    await expect(cash(host)).toHaveAttribute("data-night-cash", "4300000");
    await expect(guest.locator('[data-market-seat="0"]')).toContainText(
      "4,300,000원",
    );
    await expect(guest.locator('[data-market-world-tile="2"]')).toHaveAttribute(
      "data-market-level",
      "1",
    );
    await command(guest, "roll").click();
    await command(guest, "marketAdjust:0").click();
    await expect(cash(host)).toHaveAttribute("data-night-cash", "4740000");
    await expect(guest.locator('[data-market-seat="0"]')).toContainText(
      "4,740,000원",
    );
    for (const page of [host, guest]) {
      await expect(
        page.locator(
          '[data-confirmed-cash-from="1"][data-confirmed-cash-to="0"][data-confirmed-cash-amount="440000"]',
        ),
      ).toHaveCount(1);
    }
    await expect(host.locator('[data-receipt-kind="rent"]')).toContainText("망고 → 나");
    await expect(guest.locator('[data-receipt-kind="rent"]')).toContainText("나 → 민트");
    const cityInfo = button(host, "도시 정보 보기");
    await cityInfo.press("Enter");
    const closeInfo = button(host, "도시 정보 닫기");
    await expect(closeInfo).toBeFocused();
    await closeInfo.press("Enter");
    await expect(cityInfo).toBeFocused();
    console.log(
      "Both browsers received the actual tier-1 build and 440,000 won transfer.",
    );
    await button(host, "지갑 펼치기").click();
    const dialog = host.getByRole("dialog", { name: "내 지갑" });
    await expect(dialog).toContainText("4,740,000원");
    const expandedWidth = await dialog.locator(".nightNote").first().evaluate((n) => n.getBoundingClientRect().width);
    expect(expandedWidth).toBeGreaterThan(140);
    expect(expandedWidth).toBeGreaterThan(noteWidth * 1.4);
    await captures(host, info, "world-3-expanded-wallet");
    const graphicTotal = await dialog
      .locator(".nightNoteWell")
      .evaluateAll((nodes) =>
        nodes.reduce(
          (total, n) =>
            total +
            Number(n.getAttribute("data-denomination")) *
              Number(n.getAttribute("data-count")),
          0,
        ),
      );
    expect(graphicTotal).toBe(4740000);
    await expect(dialog).toContainText("440,000원");
    await expect(dialog.locator('[data-cash-log-kind="airport"][data-cash-log-to="1"]')).toHaveCount(0);
    await dialog.getByRole("button",{name:"테이블 기록"}).press("Enter");
    await expect(dialog.locator('[data-cash-log-kind="airport"][data-cash-log-to="1"]')).toHaveCount(1);
    await dialog.getByRole("button",{name:"내 기록"}).press("Enter");
    await expect(dialog.locator('[data-cash-log-kind="rent"]')).toContainText("망고 → 나");
    await expect(dialog.locator('[data-cash-log-kind="rent"]')).toContainText("서울 통행료");
    await host.keyboard.press("Escape");
    await expect(button(host, "지갑 펼치기")).toBeFocused();
    if (guestFallback) {
      await host.setViewportSize({ width: 1280, height: 720 });
      await clipMetrics(host, 1280, 720);
      await contrastAudit(host);
    }
    await host.setViewportSize({ width: 1920, height: 1080 });
    await clipMetrics(host, 1920, 1080);
    await contrastAudit(host);
    if (hostFallback) {
      await host.setViewportSize({ width: 844, height: 390 });
      await host.evaluate(() => {
        Object.defineProperty(HTMLElement.prototype, "requestFullscreen", {
          value: undefined,
          configurable: true,
        });
      });
      await button(host, "전체 화면").click();
      const stage = host.locator(".roomStage.immersive");
      await expect(stage).toHaveAttribute("data-fullscreen", "focus");
      await expect(stage.locator(".nightMarketMap")).toBeInViewport({
        ratio: 0.95,
      });
      await expect(stage.locator(".nightWallet")).toBeInViewport({
        ratio: 0.98,
      });
      await expect(stage.locator(".nightCommandDock")).toBeInViewport({
        ratio: 0.98,
      });
      const overflow = await stage.evaluate((node) =>
        Math.max(
          node.scrollHeight - node.clientHeight,
          node.scrollWidth - node.clientWidth,
        ),
      );
      expect(overflow).toBeLessThanOrEqual(2);
      console.log(
        "World Trip 844×390 fallback board, wallet and actions fully in viewport; fullscreen overflow:",
        overflow,
      );
      await host.keyboard.press("Escape");
      await expect(stage).toHaveCount(0);
      await host.setViewportSize({ width: 1920, height: 1080 });
    }
    // All player actions, rejoin, construction, rent and viewport assertions
    // are done before the optional GPU/compositor readback.
    await captures(host, info, "world-trip-rent-1920");
    if (
      process.env.NIGHT_CAPTURE?.split(",").includes("world-trip-wallet-1280")
    ) {
      await host.setViewportSize({ width: 1280, height: 720 });
      await button(host, "지갑 펼치기").click();
      await captures(host, info, "world-trip-wallet-1280");
    }
  } catch (error) {
    console.error(
      "World Trip browser context:",
      await Promise.all(
        [host, guest].map(async (page) => ({
          visible: await page
            .evaluate(() => document.visibilityState)
            .catch(() => "unknown"),
          stage: await page
            .locator(".roomStage")
            .count()
            .catch(() => -1),
          header: await page
            .locator(".frame > header")
            .innerText({ timeout: 1200 })
            .catch(() => "unavailable"),
        })),
      ),
    );
    throw error;
  } finally {
    start["world-trip"] = prior;
    await guest.close();
    server.closeAllConnections();
    await stop();
  }
});
