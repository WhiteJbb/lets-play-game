import { chooseOption } from "./table-select-driver.ts";
import { expect, test, type Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import express from "express";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { openDatabase } from "../server/database.ts";
import { Shed } from "../server/cards.ts";
import { start } from "../server/engine.ts";
import { seasonKst } from "../server/rank-rules.ts";
import {
  cardName,
  type Reply,
  type Request,
  type Snapshot,
} from "../shared/games.ts";
import type { RankCanonical } from "../shared/rank.ts";

test.use({
  viewport: { width: 1440, height: 900 },
  reducedMotion: "no-preference",
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--disable-gpu", "--disable-webgl"],
  },
});

const names = ["모카", "누리", "보름", "유자", "진주", "라떼"];
const users = [
  "proof_moka",
  "proof_nuri",
  "proof_boreum",
  "proof_yuja",
  "proof_jinju",
  "proof_latte",
];
// Test fixtures are immutable ledger units; UI RP is projected at read time.
const ledgerRpBefore = [1392, 1458, 1266, 1131, 1618, 1110];
const placements = [25, 29, 11, 8, 31, 3];
const history = [0, 1, 0, 1, 1, 2, 0, 2, 2, 0, 0, 1, 1, 1] as const;
const named = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });

function seedHistory(dbPath: string) {
  const db = new DatabaseSync(dbPath);
  const time = Date.now();
  const season = seasonKst(time);
  const IDs = users.map((username) =>
    Number(
      db.prepare("SELECT id FROM users WHERE username=?").get(username)!.id,
    ),
  );
  db.prepare(
    "INSERT INTO friendships(sender,recipient,accepted) VALUES (?,?,1)",
  ).run(IDs[0], IDs[1]);
  db.close();
  const writer = openDatabase(dbPath);
  try {
    // Test-only starting records use the real transaction & matchup projection.
    for (const [index, winner] of history.entries()) {
      const began = time - (history.length - index + 2) * 100;
      // For the first seconds of a new KST quarter put the sample on its current side.
      const startedAt = seasonKst(began) === season ? began : time;
      const id = "proof-history-" + String(index).padStart(2, "0");
      if (
        writer.rank.begin({
          matchId: id,
          game: "one",
          division: "solo",
          mode: "ranked",
          users: IDs,
          rules: {},
          startedAt,
        })
      )
        throw new Error("seed declined");
      const results: RankCanonical["results"] = IDs.map((_id, seat) => ({
        seat,
        rank: seat === winner ? 1 : null,
        outcome: seat === winner ? "win" : "loss",
      }));
      writer.settleRank(
        {
          id,
          game: "one",
          endedAt: startedAt + 1,
          players: IDs.map((userId, seat) => ({
            userId,
            outcome: seat === winner ? "win" : "loss",
          })),
        },
        {
          shape: "winnerOnly",
          units: results.map(({ seat, rank }) => ({
            group: rank === 1 ? 1 : 2,
            rank,
            seats: [seat],
          })),
          results,
        },
      );
    }
  } finally {
    writer.close();
  }
  const restore = new DatabaseSync(dbPath);
  try {
    // The sample explicitly specifies rating/placement and room for this day's award.
    const set = restore.prepare(
      "UPDATE rank_ladders SET rp=?,peak=?,played=? WHERE user_id=? AND game='one' AND division='solo' AND season=?",
    );
    for (const [seat, id] of IDs.entries())
      set.run(
        ledgerRpBefore[seat],
        seat === 5 ? null : ledgerRpBefore[seat],
        placements[seat],
        id,
        season,
      );
    restore
      .prepare("DELETE FROM rank_xp WHERE match_id LIKE 'proof-history-%'")
      .run();
  } finally {
    restore.close();
  }
}

test("actual six-seat One Card settles a private promotion, flips friend history and waits for new ranked consent", async ({
  page,
  browser,
}, info) => {
  test.setTimeout(180000);
  const root = mkdtempSync(join(tmpdir(), "tn5-private-rank-"));
  const dbPath = join(root, "rank.sqlite");
  const inviteCode = randomBytes(30).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath,
    signupInviteCode: inviteCode,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw Error("server unavailable");
  const origin = "http://127.0.0.1:" + address.port;
  const previous = start.one;
  start.one = (lineup) => {
    const board = new Shed(lineup, true);
    board.discard = [5];
    board.suit = 0;
    board.hands = [
      [3, 4],
      [14, 15],
      [17, 18],
      [19, 20],
      [22, 23],
      [24, 25],
    ];
    const used = new Set([...board.hands.flat(), ...board.discard]);
    board.stock = Array.from({ length: 54 }, (_, card) => card).filter(
      (card) => !used.has(card),
    );
    return board;
  };
  const sockets: { link: Socket; view?: Snapshot }[] = [];
  let other: Page | undefined;
  const command = (
    { link }: (typeof sockets)[number],
    data: Request,
  ): Promise<Reply> => link.timeout(8000).emitWithAck("request", data);
  const pref = (cookie: string, preferences: object) =>
    fetch(origin + "/api/rank/preferences", {
      method: "POST",
      headers: {
        Cookie: cookie,
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(preferences),
    });
  const openRival = (p: Page, display: string) =>
    p.getByRole("button", { name: display + " · 플레이어 메뉴", exact: true });
  async function resume(p: Page, cookie: string, seat: Reply) {
    const [name, value] = cookie.split("=", 2);
    await p
      .context()
      .addCookies([
        { name, value, url: origin, sameSite: "Strict", httpOnly: true },
      ]);
    await p.addInitScript(
      ({ code, token, origin }) => {
        if (
          window.location.origin === origin &&
          !sessionStorage.getItem("hanpan.seat")
        )
          sessionStorage.setItem(
            "hanpan.seat",
            JSON.stringify({ code, token }),
          );
      },
      { code: seat.code, token: seat.token, origin },
    );
    await p.bringToFront();
    await p.goto(origin + "/?room=" + seat.code, {
      waitUntil: "domcontentloaded",
    });
    await expect(p.locator(".waitingRoundTable")).toBeVisible({
      timeout: 35000,
    });
  }
  function connect(cookie: string) {
    const record: (typeof sockets)[number] = {
      link: io(origin, {
        transports: ["websocket"],
        extraHeaders: { Origin: origin, Cookie: cookie },
      }),
    };
    record.link.on("state", (view: Snapshot) => (record.view = view));
    sockets.push(record);
    return record;
  }
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    const cookies = [];
    for (const username of users) {
      const answer = await fetch(origin + "/api/register", {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          password: "test ranking account passphrase",
          inviteCode,
        }),
      });
      expect(answer.status).toBe(201);
      cookies.push(answer.headers.get("set-cookie")!.split(";", 1)[0]);
      const nameReply = await fetch(origin + "/api/account/nickname", {
        method: "POST",
        headers: {
          Origin: origin,
          Cookie: cookies.at(-1)!,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ displayName: names[users.indexOf(username)] }),
      });
      expect(nameReply.status).toBe(200);
    }
    seedHistory(dbPath);
    const seats: Reply[] = [];
    for (const [seat, cookie] of cookies.entries()) {
      const socket = connect(cookie);
      const place = await command(
        socket,
        seat === 0
          ? { kind: "create", game: "one", name: names[seat] }
          : { kind: "join", code: seats[0].code, name: names[seat] },
      );
      expect(place.error).toBeUndefined();
      seats.push(place);
    }

    other = await browser.newPage({
      viewport: { width: 1280, height: 720 },
      reducedMotion: "reduce",
    });
    other.on("pageerror", (error) => errors.push(error.message));
    await resume(other, cookies[1], seats[1]);
    await resume(page, cookies[0], seats[0]);
    await named(page, "랭크전").click();
    const launch = named(page, "게임 시작");
    const rival = openRival(page, "누리");
    await rival.focus();
    await rival.press("Enter");
    await page.locator(".seatContactDialog").getByRole("button", { name: "전적 보기", exact: true }).click();
    const rivalDialog = page.getByRole("dialog", { name: "누리 님과의 전적" });
    await expect(rivalDialog).toContainText("함께 14판");
    await expect(rivalDialog).toContainText("비교 가능 11판");
    await expect(rivalDialog.locator(".rankFaceoff")).toHaveAttribute(
      "aria-label",
      "5승 0무 6패",
    );
    await expect(rivalDialog.locator(".rankRecentPairs li")).toHaveCount(5);
    // The same native dialog, properly scoped to the physical desktop viewport.
    for (const viewport of [
      { width: 1280, height: 720 },
      { width: 1440, height: 900 },
      { width: 1920, height: 1080 },
    ]) {
      await page.setViewportSize(viewport);
      const box = await rivalDialog.boundingBox();
      expect(
        box &&
          box.x >= 0 &&
          box.y >= 0 &&
          box.x + box.width <= viewport.width &&
          box.y + box.height <= viewport.height,
      ).toBeTruthy();
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await rivalDialog.getByRole("tab", { name: "우리 전적" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(
      rivalDialog.getByRole("tab", { name: "친구의 기록" }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(rivalDialog).toContainText("플래티넘 III");
    await page.keyboard.press("ArrowRight");
    await expect(
      rivalDialog.getByRole("list", { name: "함께한 경기" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(rival).toBeFocused();

    await other.bringToFront();
    const reverse = openRival(other, "모카");
    await reverse.click();
    await other.locator(".seatContactDialog").getByRole("button", { name: "전적 보기", exact: true }).click();
    await expect(
      other.getByRole("dialog").locator(".rankFaceoff"),
    ).toHaveAttribute("aria-label", "6승 0무 5패");
    await other.keyboard.press("Escape");
    await named(other, "점수 반영에 동의").click();
    for (const peer of sockets.slice(2)) {
      const approve = await command(peer, {
        kind: "rankReady",
        ready: true,
        rev: peer.view?.rev,
      });
      expect(approve.error).toBeUndefined();
    }
    await page.bringToFront();
    await expect(launch).toBeEnabled();
    await launch.click();

    await page.evaluate(() => {
      const actual: string[] = [];
      (window as Window & { rankBeats?: string[] }).rankBeats = actual;
      new MutationObserver(() => {
        const stage = document
          .querySelector(".rankFinishReceipt")
          ?.getAttribute("data-rank-reveal");
        if (stage && actual.at(-1) !== stage) actual.push(stage);
      }).observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["data-rank-reveal"],
      });
    });
    await named(page, cardName(3)).click();
    await named(page, "원카드 선언하기").click();
    await other.bringToFront();
    await named(other, "한 장 뽑기").click();
    for (const [offset, peer] of sockets.slice(2).entries()) {
      await expect.poll(() => peer.view?.table?.turn).toBe(offset + 2);
      const draw = await command(peer, {
        kind: "move",
        key: "draw",
        rev: peer.view?.rev,
      });
      expect(draw.error).toBeUndefined();
    }
    await page.bringToFront();
    await named(page, cardName(4)).click();
    const makeAgain = named(page, "랭크 한 판 더");
    const gain = page.locator(".rankFinishReceipt");
    await expect(makeAgain).toBeEnabled();
    await expect(page.locator(".rankReplayCount small")).toHaveCSS("color", "rgb(193, 208, 197)");
    await expect(page.locator(".rankReplayCount small")).toHaveCSS("font-size", "13px");
    await expect(gain).toHaveAttribute("data-rank-reveal", "final");
    expect(
      await page.evaluate(
        () => (window as Window & { rankBeats?: string[] }).rankBeats,
      ),
    ).toEqual(["points", "tier", "final"]);
    await expect(gain).toContainText("플래티넘 III 승급");
    await expect(gain.locator(".rankRpMove")).toContainText("2,088");
    await expect(gain.locator(".rankRpMove")).toContainText("2,112 RP");
    await expect(gain.locator(".rankRpMove")).toContainText("+24 RP");
    await expect(gain).toContainText("다음 등급까지 88 RP");
    await expect(gain).toContainText("6승 6패");
    await expect(gain).toContainText("누리 님과");
    await expect(gain).toContainText("함께 15판");
    await expect(gain).toContainText("비교 가능 12판");
    await expect(gain).toContainText("+30 XP");
    await expect(gain).toContainText("마지막 한 장");
    await expect(other.locator(".rankFinishReceipt")).toHaveAttribute(
      "data-rank-reveal",
      "final",
    );
    await expect(other.locator(".rankRpMove")).toContainText("2,179 RP");
    await expect(other.locator(".rankRpMove")).not.toContainText("1,665");

    if (process.env.RANK_STILLS === "1") {
      await page.screenshot({ path: info.outputPath("result-host-1440.png") });
      await other.screenshot({ path: info.outputPath("result-peer-1440.png") });
      for (const [width, height] of [[1280, 720], [1920, 1080]]) {
        await page.setViewportSize({ width, height });
        const result = page.locator(".outcomeDialog");
        await result.evaluate((node) => { node.scrollTop = 0; });
        await page.screenshot({ path: info.outputPath(`rank-result-${width}.png`) });
        await result.evaluate((node) => { node.scrollTop = node.scrollHeight; });
        await expect(result.locator(".outcomeChrome button")).toBeInViewport({ ratio: 0.999 });
        expect(await result.evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
        await page.screenshot({ path: info.outputPath(`rank-result-bottom-${width}.png`) });
      }
      await page.setViewportSize({ width: 1440, height: 900 });
    }
    // Title and standings are read from post-settlement endpoints, not the demo data.
    await named(page, "칭호 장착").click();
    const account = page.getByRole("dialog", { name: "내 전적" });
    await expect(
      account.getByRole("tab", { name: "칭호와 업적" }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(account.locator(".rankCabinet > li")).toHaveCount(21);
    if (process.env.RANK_STILLS === "1") {
      await account.evaluate((e) => {
        e.scrollTop = 0;
      });
      await page.screenshot({
        animations: "disabled",
        path: info.outputPath("rank-profile-identity-1440.png"),
      });
    }
    await account.locator(".rankCabinet > li").last().scrollIntoViewIfNeeded();
    await expect(
      account.getByRole("button", { name: "계정 창 닫기" }),
    ).toBeInViewport();
    await account.getByRole("button", { name: "도전 중", exact: true }).click();
    await expect(
      account.locator('.rankCabinet [data-earned="true"]'),
    ).toHaveCount(0);
    await account.getByRole("button", { name: "획득", exact: true }).click();
    await expect(
      account.getByRole("button", { name: "첫 자리 장착", exact: true }),
    ).toBeVisible();
    await account
      .getByRole("button", { name: "첫 자리 장착", exact: true })
      .click();
    await expect(
      account.getByRole("button", { name: "첫 자리 장착 해제", exact: true }),
    ).toBeVisible();
    await account.getByRole("button", { name: "전체", exact: true }).click();
    await expect(
      account.getByRole("button", { name: "전체", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(account.locator(".rankCabinet > li")).toHaveCount(21);
    if (process.env.RANK_STILLS === "1") {
      await page.screenshot({
        animations: "disabled",
        path: info.outputPath("rank-cabinet-1440.png"),
      });
      // The PC-only pass avoids resize churn on constrained cloud runners.
      // Default proof still exercises both secondary responsive sizes.
      if (process.env.RANK_PC_ONLY !== "1") {
        await page.setViewportSize({ width: 1280, height: 720 });
        await page.screenshot({
          animations: "disabled",
          path: info.outputPath("rank-cabinet-1280.png"),
        });
        await page.setViewportSize({ width: 390, height: 844 });
        expect(
          await account.evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
        ).toBeTruthy();
        await page.screenshot({
          animations: "disabled",
          path: info.outputPath("rank-cabinet-390.png"),
        });
        await page.setViewportSize({ width: 1440, height: 900 });
      }
    }
    await chooseOption(account.getByRole("combobox", { name: "대표 칭호", exact: true }), "one-last-card");
    await expect(account.getByText("설정을 저장했어요.")).toBeVisible();
    await account.getByRole("tab", { name: "게임별 기록" }).click();
    await account.locator(".rankGuide summary").click();
    await expect(account.locator(".rankGuide")).toContainText(
      "1,800 / 1,900 / 2,000 RP",
    );
    await expect(account.locator(".rankGuide")).toContainText("승리 +30 RP");
    await expect(
      account.getByRole("list", { name: "티어별 시작 RP" }),
    ).toBeVisible();
    await expect(account.locator(".rankGuide")).toContainText(
      "5승이라고 골드가 보장되지는 않아요",
    );
    if (process.env.RANK_STILLS === "1")
      await page.screenshot({
        animations: "disabled",
        path: info.outputPath("rank-guide-1440.png"),
      });
    await account.getByRole("tab", { name: "친구 순위" }).click();
    await expect(
      account.getByRole("list", { name: "친구 순위" }),
    ).toContainText("2,112 RP");
    if (process.env.RANK_STILLS === "1")
      await page.screenshot({
        path: info.outputPath("nested-account-1440.png"),
      });
    await page.keyboard.press("Escape");
    await expect(named(page, "칭호 장착")).toBeFocused();
    if (process.env.RANK_STILLS === "1")
      await page.screenshot({
        path: info.outputPath("nested-focus-return-1440.png"),
      });
    if (process.env.RANK_STILLS === "1")
      await gain
        .screenshot({
          path: info.outputPath("rank-promotion-live-1440.png"),
          timeout: 8000,
        })
        .catch(() => {});

    const oldId = sockets[2].view?.rank?.matchId;
    await page.reload({ waitUntil: "domcontentloaded" });
    // A seen result must not reopen/replay automatically in the same session.
    await expect(page.locator(".outcomeDialog[open]")).toHaveCount(0);
    await named(page, "결과 자세히 보기").click();
    await expect(gain).toHaveAttribute("data-rank-reveal", "final");
    await expect(gain).toContainText("2,112 RP");
    // Existing host ownership transfers on disconnect. Resuming stays in the
    // same seat and restores this result, but does not take host back from Nuri.
    await expect.poll(() => sockets[2].view?.host).toBe(1);
    await makeAgain.click();
    await expect(page.getByText("랭크 동의 1/6")).toBeVisible();
    await expect(named(page, "랭크 시작")).toHaveCount(0);
    await expect(other.locator(".rankFinishReceipt")).toBeVisible();
    await named(other, "랭크 한 판 더").click();
    for (const peer of sockets.slice(2))
      expect(
        (
          await command(peer, {
            kind: "rankReady",
            ready: true,
            rev: peer.view?.rev,
          })
        ).error,
      ).toBeUndefined();
    await expect(named(page, "랭크 시작")).toHaveCount(0);
    await other.bringToFront();
    await expect(named(other, "랭크 시작")).toBeEnabled();
    await expect(named(other, "랭크 시작")).toBeInViewport();
    await named(other, "랭크 시작").click();
    await expect
      .poll(() => {
        const current = sockets[2].view;
        return (
          !!current?.rank?.matchId &&
          current.rank.matchId !== oldId &&
          !current.table?.result
        );
      })
      .toBe(true);
    await expect(page.locator(".rankFinishReceipt")).toHaveCount(0);

    // Response privacy is verified in the actual API after an opt-out.
    expect((await pref(cookies[1], { friendsVisible: false })).ok).toBeTruthy();
    const privacy = await fetch(
      origin +
        "/api/rank/rivals/" +
        users[1] +
        "?game=one&division=solo&mode=ranked",
      { headers: { Cookie: cookies[0] } },
    );
    const hidden = (await privacy.json()) as {
      versus?: { comparable: number };
      badge?: unknown;
      level?: unknown;
    };
    expect(privacy.ok).toBeTruthy();
    expect(hidden.badge).toBeUndefined();
    expect(hidden.level).toBeUndefined();
    expect(hidden.versus?.comparable).toBe(12);
    expect(errors).toEqual([]);
  } finally {
    start.one = previous;
    await other?.close();
    for (const record of sockets) record.link.close();
    await stop();
    server.close();
    rmSync(root, { recursive: true, force: true });
  }
});
