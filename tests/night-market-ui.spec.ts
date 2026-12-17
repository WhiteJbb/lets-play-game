import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { io, type Socket } from "socket.io-client";
import type { Down, Reply, Up } from "../shared/games.ts";
import { createApp } from "../server/app.ts";
import { NightMarket } from "../server/night-market.ts";
import { start } from "../server/engine.ts";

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

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const command = (page: Page, stem: string) =>
  page.locator('.nightCommands [data-market-choice="' + stem + '"]');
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
async function clipMetrics(page: Page, width: number, height: number) {
  await expect(page.locator(".nightWallet")).toBeInViewport({ ratio: 0.98 });
  await expect(page.locator(".nightCommandDock")).toBeInViewport({
    ratio: 0.98,
  });
  const metrics = await HUD(page).evaluate((n) => ({
    visibleBoard: n.querySelector(".nightMarketMap")?.getBoundingClientRect()
      .width,
    extent: document.documentElement.scrollHeight,
    scroll: document.documentElement.scrollWidth,
  }));
  expect(metrics.visibleBoard).toBeGreaterThan(width * 0.73);
  expect(metrics.extent).toBeLessThanOrEqual(height + 1);
  expect(metrics.scroll).toBeLessThanOrEqual(width);
  console.log("Night board at " + width + "×" + height, metrics);
}

test("Night Market production friend room: physical wallet, distinct Seoul cues and PC viewport", async ({
  browser,
  page: host,
}, info) => {
  test.setTimeout(260000);
  const prior = start["world-trip"];
  const diceQueue = [1, 1, 2, 2, 1, 1, 6, 6, 6, 6];
  start["world-trip"] = (names) =>
    new NightMarket(names, { die: () => diceQueue.shift() ?? 1 });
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
      };
      scope.nightFx = new Set();
      scope.nightNoteFx = new Map();
      const collect = () => {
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
      });
    });
  };
  try {
    for (const page of [host, guest]) {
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
    const code = (await inviter.textContent())?.trim();
    const link = origin + "/?room=" + code;
    await expect(host).toHaveURL(link);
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
        ({ code, token }) => {
          sessionStorage.setItem(
            "hanpan.seat",
            JSON.stringify({ code, token }),
          );
        },
        { code, token: issued.token },
      );
    } finally {
      guestSocket.close();
    }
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
      const scene = page.locator('.nightWorld[data-market-3d="three"]');
      await expect(scene).toBeVisible({ timeout: 45000 });
      await expect(scene.locator("[data-night-render-ready=true]")).toBeVisible(
        { timeout: 45000 },
      );
      await expect(scene.locator("[data-market-world-tile]")).toHaveCount(32);
    }
    await host.bringToFront();
    console.log("Both real WebGL boards opened.");
    await expect(cash(host)).toHaveText("6,000,000원");
    const counts = host.locator(".nightWallet .nightNoteWell");
    expect(
      await counts.evaluateAll((nodes) =>
        nodes.map((n) => Number(n.getAttribute("data-count"))),
      ),
    ).toEqual([5, 3, 8, 2, 4]);
    await clipMetrics(host, 1440, 900);
    await clipMetrics(guest, 1280, 720);
    await command(host, "roll").click();
    await expect(HUD(host)).toHaveAttribute("data-night-phase", "purchase");
    await expect(host.locator(".nightCommandInfo")).toContainText("서울");
    await command(host, "marketBuy").click();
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
    await command(host, "roll").click();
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
    await expect(preview).toHaveText(/다음 건물 견본.*한옥 중정 빌라/);
    await expect(
      guest.locator("[data-market-construction-preview]"),
    ).toHaveCount(0);
    await expect(host.locator('[data-market-world-tile="2"]')).toHaveAttribute(
      "data-market-level",
      "0",
    );
    await button(host, "견본 접기").click();
    await expect(preview).toHaveCount(0);
    await button(host, "다음 건물 보기").click();
    await expect(preview).toBeVisible();
    console.log(
      "Only the owner previewed the exact next tier, without advancing the actual empty lot.",
    );
    await command(host, "marketBuild").click();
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
    console.log(
      "Both browsers received the actual tier-1 build and 440,000 won transfer.",
    );
    await button(host, "지갑 펼치기").click();
    const dialog = host.getByRole("dialog", { name: "내 지갑" });
    await expect(dialog).toContainText("4,740,000원");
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
    await host.keyboard.press("Escape");
    await expect(button(host, "지갑 펼치기")).toBeFocused();
    await host.setViewportSize({ width: 1920, height: 1080 });
    await clipMetrics(host, 1920, 1080);
    // All player actions, rejoin, construction, rent and viewport assertions
    // are done before the optional GPU/compositor readback.
    await captures(host, info, "world-trip-rent-1920");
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
    await stop();
  }
});
