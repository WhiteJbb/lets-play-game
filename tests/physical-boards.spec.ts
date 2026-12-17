import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Domino } from "../server/boards.ts";
import { Liar } from "../server/dice.ts";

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
    await details.getByLabel("닉네임").fill("민트");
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
      a.once("dialog", (dialog) => dialog.accept());
      await by(a, "현재 판 중단하기").click();
      await a.getByLabel("게임 변경").selectOption(id);
      await by(a, "게임 시작").click();
    };
    await switchGame("liar");
    await expect(
      b.locator(".tableSeat [aria-label$='비공개 주사위']"),
    ).toHaveCount(1);
    await expect(b.locator(".liarEvidence")).toHaveCount(0);
    await a.locator(".bid select").first().selectOption("3");
    await a.locator(".bid select").last().selectOption("bid:3:4");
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
    for (let x = 1; x <= 5; x++) {
      await by(a, x + "열 8행").click();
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
    await a.getByLabel("게임 변경").selectOption("janggi");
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
