import { chooseOption } from "./table-select-driver.ts";
import { memberName } from "./fixtures/nickname.ts";
import { chooseWaitingGame } from "./waiting-choice.ts";
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Domino } from "../server/boards.ts";
import { Liar } from "../server/dice.ts";
import { ChessTable } from "../server/chess.ts";
import { Janggi } from "../server/janggi.ts";
import { Yut } from "../server/yut.ts";

const by = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });

test("live physical tables: selectable domino ends, truthful reveal and visible winning line", async ({
  page: a,
  browser,
}, info) => {
  const seeds = [start.domino, start.liar];
  start.domino = (names) => {
    const g = new Domino(names);
    g.chain = [
      [6, 6],
      [6, 0],
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 6],
      [6, 5],
      [5, 4],
      [4, 4],
      [4, 0],
      [0, 3],
      [3, 6],
    ];
    g.hands[0] = [
      [2, 6],
      [2, 3],
    ];
    return g;
  };
  start.liar = (names) => {
    const g = new Liar(names);
    g.cups = [
      [4, 4, 1, 2, 3],
      [3, 5, 5, 6, 6],
    ];
    return g;
  };
  const invite = randomBytes(32).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: invite,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const b = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await a.setViewportSize({ width: 1440, height: 900 });
  const addr = server.address();
  if (!addr || typeof addr !== "object") throw Error("fixture listen");
  const url = "http://127.0.0.1:" + addr.port;
  try {
    expect(
      (
        await a.request.post(url + "/api/register", {
          headers: { Origin: url },
          data: {
            username: "physical_fixture",
            password: "visual fixture password",
            inviteCode: invite,
          },
        })
      ).status(),
    ).toBe(201);
    await a.goto(url);
    await by(a, "도미노 2–4인").click();
    const details = a.getByRole("dialog", { name: "도미노" });
    await memberName(a, "민트");
    await details
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await expect(a.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
    await b.goto(a.url());
    await b.getByLabel("닉네임").fill("망고");
    await by(b, "입장하기").tap();
    await by(a, "게임 시작").click();
    const piece = by(a, "2 · 6 도미노 패");
    await piece.click();
    await expect(by(a, "왼쪽에 2·6")).toBeVisible();
    await expect(by(a, "오른쪽에 2·6")).toBeVisible();
    // The previews face the real matching end, not the hand's stored order.
    await expect(by(a, "왼쪽에 2·6").locator(".bone")).toHaveAttribute(
      "aria-label",
      "2·6",
    );
    await expect(by(a, "오른쪽에 2·6").locator(".bone")).toHaveAttribute(
      "aria-label",
      "6·2",
    );
    await a
      .locator(".dominoScene")
      .screenshot({ path: info.outputPath("domino-ends-1440.png") });
    await by(a, "오른쪽에 2·6").click();
    const chain = b.locator(".dominoTrack");
    await expect(chain.locator(".dominoJoint")).toHaveCount(13);
    await expect(chain.locator(".dominoJoint").last()).toHaveAttribute(
      "aria-label",
      "6 · 2",
    );
    await expect
      .poll(() => chain.evaluate((el) => el.scrollLeft))
      .toBeGreaterThan(20);
    expect(await chain.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
      true,
    );
    await b
      .locator(".dominoScene")
      .screenshot({ path: info.outputPath("domino-rail-390.png") });

    const switchGame = async (id: string) => {
      await by(a, "현재 판 중단하기").click();
      await a
        .getByRole("alertdialog")
        .getByRole("button", { name: "판 끝내기", exact: true })
        .click();
      await chooseWaitingGame(a, id);
      await by(a, "게임 시작").click();
    };
    await switchGame("liar");
    await expect(
      b.locator(".tableSeat [aria-label$='비공개 주사위']"),
    ).toHaveCount(1);
    await expect(b.locator(".liarEvidence")).toHaveCount(0);
    await chooseOption(a.locator(".bid [role=combobox]").first(), "3");
    await chooseOption(a.locator(".bid [role=combobox]").last(), "bid:3:4");
    await by(a, "선언").click();
    await by(b, "도전!").tap();
    const tally = b.getByLabel("4 눈, 선언 3개, 실제 2개");
    await expect(tally).toBeVisible();
    await expect(b.locator(".liarEvidenceRow [data-matches=true]")).toHaveCount(
      2,
    );
    await expect(
      b.locator(".liarEvidenceRow[data-lost=true] strong"),
    ).toContainText(/민트/);
    await b
      .locator(".liarScene")
      .screenshot({ path: info.outputPath("liar-evidence-390.png") });
    await by(a, "다음 굴림").click();
    await expect(b.locator(".liarEvidence")).toHaveCount(0);

    await switchGame("gomoku");
    await by(a, "두 번 눌러 두기").click();
    await by(a, "1열 8행").click();
    await expect(a.locator(".woodGrid [data-preview=true]")).toHaveCount(1);
    await expect(a.locator(".woodGrid [data-hit=true]")).toHaveCount(0);
    await expect(b.locator(".woodGrid [data-preview=true]")).toHaveCount(0);
    await a
      .locator(".play")
      .screenshot({ path: info.outputPath("gomoku-aim-1440.png") });
    await by(a, "1열 8행").click();
    await expect(b.locator(".woodGrid [data-hit=true]")).toHaveCount(1);
    await by(a, "두 번 눌러 두기").click();
    for (let x = 1; x <= 5; x++) {
      if (x > 1) await by(a, x + "열 8행").click();
      if (x < 5) await by(b, x + "열 9행").tap();
    }
    await expect(a.locator(".woodGrid [data-winning=true]")).toHaveCount(5);
    await expect(b.locator(".woodGrid .winningRail")).toHaveAttribute(
      "points",
      "0.5,7.5 1.5,7.5 2.5,7.5 3.5,7.5 4.5,7.5",
    );
    await expect(b.locator(".woodGrid .winningRail")).toHaveCSS(
      "stroke-width",
      "4px",
    );
    await expect(b.locator(".woodGrid [data-winning=true]")).toHaveCount(5);
    await b
      .locator(".gomokuScene")
      .screenshot({ path: info.outputPath("gomoku-winning-390.png") });
    await by(a, "대기실로").click();
    await chooseWaitingGame(a, "janggi");
    await by(a, "게임 시작").click();
    await a.evaluate(() => window.scrollTo(0, 0));
    const janggi = a.getByRole("group", { name: "장기판" });
    await expect(janggi).toBeVisible();
    const jBoard = await janggi.boundingBox();
    const pass = await by(a, "한 수 쉼").boundingBox();
    expect(jBoard!.width).toBeGreaterThanOrEqual(460);
    expect(Math.abs((jBoard!.width * 10) / 9 - jBoard!.height)).toBeLessThan(1);
    expect(pass!.y + pass!.height).toBeLessThanOrEqual(900);
    console.log(
      "1440x900 Janggi board",
      Math.round(jBoard!.width),
      "pass-button bottom",
      Math.round(pass!.y + pass!.height),
    );
  } finally {
    [start.domino, start.liar] = seeds;
    await b.close();
    await stop();
  }
});

test("craft: server-verified captures, clear facing kings, and legal Yut route previews", async ({
  page: a,
  browser,
}, info) => {
  const seeds = [start.chess, start.janggi, start.yut];
  start.chess = (names) =>
    new ChessTable(names, "4k3/1P6/8/3pP3/8/8/8/4K3 w - d6 0 2");
  start.janggi = (names) =>
    new Janggi(
      names,
      Object.assign(Array<string>(90).fill(""), {
        13: "k",
        40: "R",
        41: "s",
        76: "K",
      }),
    );
  start.yut = (names) => {
    const yut = new Yut(names);
    yut.positions[0] = [5, 0, 0, 0];
    yut.throwSticks([1, 1, 1, 0]);
    return yut;
  };
  const invite = randomBytes(32).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: invite,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const b = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  await a.setViewportSize({ width: 1440, height: 900 });
  const addr = server.address();
  if (!addr || typeof addr !== "object") throw Error("fixture listen");
  const url = "http://127.0.0.1:" + addr.port;
  const cell = (p: Page, key: string) => p.locator(`[data-square="${key}"]`);
  const shot = (p: Page, file: string) =>
    p.locator(".play").screenshot({ path: info.outputPath(file) });
  const startGame = async (id: string) => {
    await chooseWaitingGame(a, id);
    await by(a, "게임 시작").click();
  };
  const finish = async () => {
    await by(a, "현재 판 중단하기").click();
    await a
      .getByRole("alertdialog")
      .getByRole("button", { name: "판 끝내기", exact: true })
      .click();
  };
  try {
    expect(
      (
        await a.request.post(url + "/api/register", {
          headers: { Origin: url },
          data: {
            username: "crafted_fixture",
            password: "crafted fixture password",
            inviteCode: invite,
          },
        })
      ).status(),
    ).toBe(201);
    await a.goto(url);
    await by(a, "체스 2인").click();
    const details = a.getByRole("dialog", { name: "체스" });
    await memberName(a, "솔");
    await details
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await expect(a.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
    await b.goto(a.url());
    await b.getByLabel("닉네임").fill("별");
    await by(b, "입장하기").tap();
    await by(a, "게임 시작").click();
    await cell(a, "b7").click();
    await cell(a, "b8").click();
    const promo = a.getByRole("group", { name: "승격할 기물 선택" });
    await expect(promo.locator(".promotionPieces button")).toHaveCount(4);
    await expect(promo.getByRole("button", { name: "나이트" })).toHaveText(
      "나이트",
    );
    await shot(a, "chess-promotion-1440.png");
    await a.keyboard.press("Escape");
    await expect(promo).toHaveCount(0);
    await expect(cell(a, "b7")).toBeFocused();
    await cell(a, "e5").click();
    await expect(cell(a, "d6")).toHaveClass(/take/);
    await cell(a, "d6").click();
    await expect(b.getByLabel("백이 잡은 기물").locator("li")).toHaveCount(1);
    await b.reload();
    await expect(b.getByLabel("백이 잡은 기물").locator("li")).toHaveAttribute(
      "aria-label",
      "흑 폰",
    );
    await shot(b, "chess-capture-390.png");
    await finish();

    await startGame("janggi");
    await cell(a, "e6").click();
    await cell(a, "f6").click();
    await expect(b.locator(".janggiLines .facingKings")).toHaveAttribute(
      "d",
      "M45 15V85",
    );
    await expect(b.getByLabel("초가 잡은 기물").locator("li")).toHaveAttribute(
      "aria-label",
      "한 병",
    );
    await shot(a, "janggi-facing-1440.png");
    await shot(b, "janggi-facing-390.png");
    await by(b, "빅장 수락").tap();
    await expect(a.locator(".winner")).toContainText("빅장");
    await by(a, "대기실로").click();

    await startGame("yut");
    await a.locator('[data-motion-square="yut5"]').click();
    await expect(a.locator(".yutRouteInk")).toHaveCount(2);
    await expect(a.locator(".yutNode.aim")).toHaveCount(2);
    await expect(b.locator(".yutRouteInk")).toHaveCount(0);
    await shot(a, "yut-routes-1440.png");
    await a.setViewportSize({ width: 390, height: 844 });
    await shot(a, "yut-routes-390.png");
    await a.locator('[data-motion-square="yut23"]').click();
    await expect(
      b.locator('[data-motion-square="yut23"] .bluePawn'),
    ).toBeVisible();
    await expect(a.locator(".yutRouteInk")).toHaveCount(0);
    expect(
      await a.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  } finally {
    [start.chess, start.janggi, start.yut] = seeds;
    await b.close();
    stop();
    server.close();
  }
});
