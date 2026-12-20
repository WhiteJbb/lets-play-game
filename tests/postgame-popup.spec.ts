import { chooseOption } from "./table-select-driver.ts";
import { expect, test, type Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Shed } from "../server/cards.ts";
import {
  ids,
  cardName,
  type Down,
  type Up,
  type Snapshot,
  type Request,
  type Reply,
} from "../shared/games.ts";

test.use({
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--disable-webgl", "--disable-gpu"],
  },
});
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
const popup = (page: Page) =>
  page.locator(
    "dialog.outcomeDialog[open], dialog.journeyVault[data-final-outcome][open]",
  );
const layouts = [
  [1280, 720],
  [1440, 900],
  [1920, 1080],
] as const;

async function centered(p: Page) {
  const dlg = popup(p);
  await expect(dlg).toBeVisible();
  const b = await dlg.boundingBox();
  const v = p.viewportSize()!;
  expect(b).not.toBeNull();
  expect(Math.abs(b!.x + b!.width / 2 - v.width / 2)).toBeLessThanOrEqual(2);
  expect(Math.abs(b!.y + b!.height / 2 - v.height / 2)).toBeLessThanOrEqual(2);
  expect(b!.x).toBeGreaterThanOrEqual(0);
  expect(b!.y).toBeGreaterThanOrEqual(0);
}

test("all 16 real solo engines finish into a centered, dismissible result at desktop sizes", async ({
  page,
}, info) => {
  test.setTimeout(100000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(
    new URL(
      "/debug",
      process.env.POSTGAME_SOLO_ORIGIN ?? "http://127.0.0.1:4318",
    ).toString(),
  );
  await page.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
  for (const [i, id] of ids.entries()) {
    const [width, height] = layouts[i % layouts.length];
    await page.setViewportSize({ width, height });
    await chooseOption(page.getByLabel("미리볼 게임"), id);
    await button(page, "게임 시작").click();
    if (id === "stud") {
      await button(page, "전체 화면").click();
      await expect(page.locator(".roomStage")).toHaveAttribute(
        "data-fullscreen",
        "native",
      );
    }
    const finish = page.getByRole("button", {
      name: "결과까지 진행",
      exact: true,
      includeHidden: true,
    });
    if (id === "stud")
      await finish.evaluate((node) => (node as HTMLButtonElement).click());
    else await finish.click();
    const dlg = popup(page);
    await centered(page);
    if (id === "journey")
      await expect(
        dlg
          .getByRole("navigation", { name: "최종 순위" })
          .getByRole("button")
          .first(),
      ).toBeVisible();
    else if (id === "world-trip")
      await expect(dlg.locator(".nightSettlement ol li")).toHaveCount(
        Number(
          (
            await page
              .getByRole("combobox", { name: "플레이 인원" })
              .innerText()
          )
            .trim()
            .replace(/명$/u, ""),
        ),
      );
    else
      await expect(
        dlg
          .getByRole("list", { name: "참가자 최종 기록" })
          .getByRole("listitem")
          .first(),
      ).toBeVisible();
    if (id === "stud" && process.env.POSTGAME_CAPTURE)
      await dlg.screenshot({ path: info.outputPath("stud-postgame.png") });
    await expect(
      dlg.getByRole("button", {
        name: id === "journey" ? "닫기" : "결과 닫기",
        exact: true,
      }),
    ).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dlg).toHaveCount(0);
    if (id === "stud") {
      const native = await page.evaluate(
        () => document.fullscreenElement !== null,
      );
      if (native) await button(page, "전체 화면 종료").click();
    }
    const reopen = button(
      page,
      id === "journey"
        ? "정산과 순위"
        : id === "world-trip"
          ? "정산 다시 보기"
          : "결과 자세히 보기",
    );
    await expect(reopen).toBeVisible();
    await reopen.press("Enter");
    await centered(page);
    await page.keyboard.press("Escape");
    await expect(dlg).toHaveCount(0);
  }
  expect(errors).toEqual([]);
});

test("actual normal and ranked room settle into private seats' popups and do not replay on same-session reload", async ({
  page,
  browser,
}) => {
  test.setTimeout(95000);
  const restore = start.one;
  start.one = (names) => {
    const game = new Shed(names, true);
    game.hands = [
      [4, 5],
      [14, 15],
    ];
    game.discard = [3];
    game.suit = 0;
    game.stock = [36, 35, 34, 33, 32, 31, 30];
    return game;
  };
  const inviteCode = randomBytes(24).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: inviteCode,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr === "string") throw Error("fixture listener");
  const origin = "http://127.0.0.1:" + addr.port;
  const peer = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  const sockets: Socket<Down, Up>[] = [];
  async function register(username: string) {
    const res = await fetch(origin + "/api/register", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({
        username,
        password: "local fixture board password",
        inviteCode,
      }),
    });
    expect(res.status).toBe(201);
    return res.headers.get("set-cookie")!.split(";", 1)[0];
  }
  async function wire(cookie: string) {
    const socket: Socket<Down, Up> = io(origin, {
      forceNew: true,
      extraHeaders: { Origin: origin, Cookie: cookie },
    });
    sockets.push(socket);
    let state: Snapshot;
    socket.on("state", (value) => {
      state = value;
    });
    await new Promise<void>((done) => socket.once("connect", done));
    const command = (request: Request) =>
      socket.timeout(8000).emitWithAck("request", request) as Promise<Reply>;
    return {
      socket,
      command,
      get state() {
        return state;
      },
    };
  }
  async function resume(p: Page, cookie: string, seat: Reply) {
    const [name, value] = cookie.split("=", 2);
    await p
      .context()
      .addCookies([
        { name, value, url: origin, httpOnly: true, sameSite: "Strict" },
      ]);
    await p.goto(origin + "/", { waitUntil: "domcontentloaded" });
    await p.evaluate(
      ({ code, token }) =>
        sessionStorage.setItem("hanpan.seat", JSON.stringify({ code, token })),
      seat,
    );
    await p.goto(origin + "/?room=" + seat.code, {
      waitUntil: "domcontentloaded",
    });
    await expect(p.locator(".roomStage")).toHaveAttribute(
      "data-phase",
      "waiting",
      { timeout: 15000 },
    );
  }
  try {
    const aCookie = await register("popup_mint"),
      bCookie = await register("popup_guest");
    for (const mode of ["normal", "ranked"] as const) {
      const a = await wire(aCookie),
        b = await wire(bCookie);
      const aSeat = await a.command({
        kind: "create",
        game: "one",
        name: "민트",
      });
      const bSeat = await b.command({
        kind: "join",
        code: aSeat.code,
        name: "망고",
      });
      expect(aSeat.error ?? bSeat.error).toBeUndefined();
      if (mode === "ranked") {
        expect(
          (
            await a.command({
              kind: "rankMode",
              mode,
              rev: a.state.rev,
            })
          ).error,
        ).toBeUndefined();
        await b.command({ kind: "sync" });
        expect(
          (
            await b.command({
              kind: "rankReady",
              ready: true,
              rev: b.state.rev,
            })
          ).error,
        ).toBeUndefined();
      }
      await resume(page, aCookie, aSeat);
      await resume(peer, bCookie, bSeat);
      a.socket.close();
      b.socket.close();
      await page.bringToFront();
      await button(page, "게임 시작").click();
      await button(page, cardName(4)).click();
      await button(page, "원카드 선언하기").click();
      await peer.bringToFront();
      await button(peer, "한 장 뽑기").click();
      if (mode === "ranked") {
        await peer.emulateMedia({ reducedMotion: "no-preference" });
        await button(peer, "게임 방법").click();
        await expect(
          peer.getByRole("dialog", { name: "원카드" }),
        ).toBeVisible();
        await peer.evaluate(() => {
          const seen: string[] = [];
          Object.assign(window, { postgameRevealStages: seen });
          new MutationObserver(() => {
            const node =
              document.querySelector<HTMLElement>(".rankFinishReceipt");
            if (node?.dataset.rankReveal) seen.push(node.dataset.rankReveal);
          }).observe(document.body, {
            subtree: true,
            childList: true,
            attributes: true,
            attributeFilter: ["data-rank-reveal"],
          });
        });
      }
      await page.bringToFront();
      await button(page, cardName(5)).click();
      await expect(
        popup(page).getByRole("heading", { name: "승리", exact: true }),
      ).toBeVisible();
      await expect(popup(page).locator(".finishStatement")).toHaveText(
        "popup_mint 승리",
      );
      if (mode === "ranked") {
        await peer.bringToFront();
        await expect(peer.locator(".roomStage")).toHaveAttribute(
          "data-phase",
          "result",
        );
        await expect(popup(peer)).toHaveCount(0);
        await expect(peer.locator(".rankFinishReceipt")).toHaveCount(0);
        await peer.keyboard.press("Escape");
        await expect(popup(peer).locator(".rankFinishReceipt")).toHaveAttribute(
          "data-rank-reveal",
          "final",
        );
        const stages = () =>
          peer.evaluate(
            () =>
              (window as Window & { postgameRevealStages?: string[] })
                .postgameRevealStages ?? [],
          );
        expect(await stages()).toContain("points");
        await peer.keyboard.press("Escape");
        await expect(popup(peer)).toHaveCount(0);
        const before = (await stages()).filter(
          (stage) => stage === "points",
        ).length;
        await button(peer, "결과 자세히 보기").click();
        await expect(popup(peer).locator(".rankFinishReceipt")).toHaveAttribute(
          "data-rank-reveal",
          "final",
        );
        expect(
          (await stages()).filter((stage) => stage === "points"),
        ).toHaveLength(before);
      }
      await expect(
        popup(peer).getByRole("heading", { name: "패배", exact: true }),
      ).toBeVisible();
      await expect(popup(peer).locator(".finishStatement")).toHaveText(
        "popup_mint 승리",
      );
      if (mode === "ranked") {
        await expect(popup(page).locator(".rankFinishReceipt")).toBeVisible();
        await expect(popup(peer).locator(".rankFinishReceipt")).toBeVisible();
        await expect(popup(page).getByText("랭크 동의 0/2")).toBeVisible();
        await expect(button(page, "랭크 시작")).toHaveCount(0);
      } else {
        await expect(button(page, "다시 하기")).toBeEnabled();
        await expect(button(peer, "다시 하기")).toHaveCount(0);
      }
      await page.keyboard.press("Escape");
      await expect(popup(page)).toHaveCount(0);
      await expect(button(page, "결과 자세히 보기")).toBeFocused();
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.locator(".roomStage")).toHaveAttribute(
        "data-phase",
        "result",
      );
      await expect(popup(page)).toHaveCount(0);
      await button(page, "결과 자세히 보기").press("Enter");
      await centered(page);
      if (mode === "ranked")
        await expect(popup(page).locator(".rankFinishReceipt")).toHaveAttribute(
          "data-rank-reveal",
          "final",
        );
      for (const p of [page, peer]) {
        await p.keyboard.press("Escape");
        await button(p, "나가기").click();
      }
    }
  } finally {
    await peer.close();
    for (const socket of sockets) socket.close();
    stop();
    server.close();
    start.one = restore;
  }
});
