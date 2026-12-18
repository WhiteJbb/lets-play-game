import { memberName } from "./fixtures/nickname.ts";
import { expect, test } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Shed } from "../server/cards.ts";
import { COLOR_JOKER, MONO_JOKER, type Snapshot } from "../shared/games.ts";
test("live joker move: hidden opponent hand, distinct faces, unanswerable stacked color attack", async ({
  page,
  browser,
}, info) => {
  const original = start.one;
  start.one = (names) => {
    const g = new Shed(names, true);
    g.hands = [
      [MONO_JOKER, 39, 25],
      [COLOR_JOKER, 1, 27],
      ...[32, 33, 34, 35].slice(0, names.length - 2).map((card) => [card]),
    ];
    g.stock = Array.from({ length: 32 }, (_, i) => i + 12).filter(
      (c) => ![25, 27, 32, 33, 34, 35, 39].includes(c),
    );
    g.discard = [4];
    g.suit = 0;
    return g;
  };
  const invite = randomBytes(32).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: invite,
  });
  app.use(express.static("dist"));
  const phone = await browser.newPage({
    viewport: { width: 320, height: 765 },
    hasTouch: true,
  });
  const extraSeats: Socket[] = [];
  let nextSeat: Snapshot | undefined;
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw Error("fixture server");
    const url = "http://127.0.0.1:" + address.port;
    const signup = await page.request.post(url + "/api/register", {
      headers: { Origin: url },
      data: {
        username: "joker_host",
        password: "local browser passphrase",
        inviteCode: invite,
      },
    });
    expect(signup.status()).toBe(201);
    await page.goto(url + "/");
    await page
      .getByRole("button", { name: "원카드 2–6인", exact: true })
      .click();
    await memberName(page, "민트");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await expect(page.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
    await phone.goto(page.url());
    await phone.getByLabel("닉네임").fill("열글자이름가나다라");
    await phone.getByRole("button", { name: "입장하기", exact: true }).click();
    await expect(phone.locator(".roomTitle")).toBeVisible();
    const code = await page.locator(".copy b").innerText();
    for (const name of ["단풍", "가을", "여름", "겨울"]) {
      const client = io(url, {
        transports: ["websocket"],
        extraHeaders: { Origin: url },
      });
      extraSeats.push(client);
      if (name === "단풍")
        client.on("state", (view: Snapshot) => {
          nextSeat = view;
        });
      const reply = await client
        .timeout(5000)
        .emitWithAck("request", { kind: "join", code, name });
      expect(reply.error).toBeUndefined();
    }

    await page.getByRole("button", { name: "게임 시작", exact: true }).click();
    await expect(page.locator(".hand [data-joker=mono]")).toBeVisible();
    await expect(phone.locator(".hand [data-joker=color]")).toBeVisible();
    for (const p of [page, phone])
      await expect(p.locator(".tableSeats [data-joker]")).toHaveCount(0);
    await page.getByRole("button", { name: "흑백 조커", exact: true }).click();
    await expect(
      phone.locator(".stationsDiscard [data-joker=mono]"),
    ).toBeVisible();
    const color = phone.getByRole("button", { name: "컬러 조커", exact: true });
    await expect(color).toBeEnabled();
    await phone
      .locator(".play")
      .screenshot({ path: info.outputPath("mono-color-choice-320.png") });
    for (const width of [1280, 1440, 320]) {
      await phone.setViewportSize({
        width,
        height: width === 1280 ? 720 : 900,
      });
      await expect(phone.locator(".tableSeats .tableSeat")).toHaveCount(5);
      await expect(phone.locator(".selfTag > small")).toHaveText("3장");
      await expect(phone.locator(".handCaption")).not.toContainText("3장");
      await expect(phone.locator(".suitRouting [data-on=true]")).toHaveCount(1);
      await expect(phone.locator(".suitRouting button")).toHaveCount(0);
      const aligned = await phone.locator(".cardCourt").evaluate((court) => {
        const rect = (selector: string) =>
          court.querySelector(selector)!.getBoundingClientRect();
        const middle = (r: DOMRect) => r.top + r.height / 2;
        const tag = rect(".selfTag");
        const hint = rect(".handCaption");
        const fan = rect(".hand .cards");
        return {
          suitCenterDifference: Math.abs(
            middle(rect(".suitRouting strong")) -
              middle(rect(".suitRouting [data-on]")),
          ),
          seatCenterDifference: Math.abs(
            middle(rect(".selfTag > span")) - middle(rect(".selfTag > small")),
          ),
          belowSeat: hint.top - tag.bottom,
          beforeCards: fan.top - hint.bottom,
        };
      });
      if (width !== 320)
        await phone
          .locator(".play")
          .screenshot({ path: info.outputPath(`joker-table-${width}.png`) });
      expect(aligned, JSON.stringify(aligned)).toEqual({
        suitCenterDifference: expect.any(Number),
        seatCenterDifference: expect.any(Number),
        belowSeat: expect.any(Number),
        beforeCards: expect.any(Number),
      });
      expect(aligned.suitCenterDifference).toBeLessThanOrEqual(2);
      expect(aligned.seatCenterDifference).toBeLessThanOrEqual(2);
      expect(aligned.belowSeat).toBeGreaterThanOrEqual(4);
      expect(aligned.beforeCards).toBeGreaterThanOrEqual(-1);
      for (const variant of ["mono", "color"]) {
        const card = phone.locator(`[data-joker=${variant}]`);
        await expect(card.locator(".jokerIndex")).toHaveText([
          "JOKER",
          "JOKER",
        ]);
        const print = await card.evaluate((face) => {
          const canvas = face.querySelector(".cardPrintCanvas")!;
          const art = canvas.querySelector("img")!;
          return {
            filter: getComputedStyle(canvas).filter,
            imageReady: art.complete && art.naturalWidth > 0,
            indexes: [...canvas.querySelectorAll(".jokerIndex")].map(
              (index) => {
                const css = getComputedStyle(index);
                const item = index as HTMLElement;
                const box = canvas as HTMLElement;
                return {
                  writingMode: css.writingMode,
                  whiteSpace: css.whiteSpace,
                  horizontalFit:
                    item.offsetLeft >= 0 &&
                    item.offsetLeft + item.offsetWidth <= box.clientWidth + 1,
                  verticalFit:
                    item.offsetTop >= 0 &&
                    item.offsetTop + item.offsetHeight <= box.clientHeight + 1,
                  fontSize: css.fontSize,
                  dimensions: [
                    item.offsetLeft,
                    item.offsetTop,
                    item.offsetWidth,
                    item.offsetHeight,
                    box.clientWidth,
                    box.clientHeight,
                  ],
                };
              },
            ),
          };
        });
        if (width !== 320)
          await card.screenshot({
            path: info.outputPath(`joker-${variant}-${width}.png`),
          });
        expect(print.filter).toBe(variant === "mono" ? "grayscale(1)" : "none");
        expect(print.imageReady).toBe(true);
        for (const index of print.indexes) {
          expect(index).toMatchObject({
            writingMode: "vertical-rl",
            whiteSpace: "nowrap",
            horizontalFit: true,
            verticalFit: true,
          });
        }
      }
    }
    await color.tap();
    await expect(
      page.locator(".stationsDiscard [data-joker=color]"),
    ).toBeVisible();
    await expect(page.locator(".fieldTop strong")).toContainText("19장");
    await expect
      .poll(() => nextSeat?.table?.moves)
      .toEqual([{ key: "draw", label: "공격 받기 · 19장" }]);
    expect(
      (
        await extraSeats[0].timeout(5000).emitWithAck("request", {
          kind: "move",
          rev: nextSeat?.rev,
          key: "draw",
        })
      ).error,
    ).toBeUndefined();
    await expect.poll(() => nextSeat?.table?.hand?.length).toBe(20);

    await expect(page.locator(".tableSeats [data-joker]")).toHaveCount(0);
  } finally {
    extraSeats.forEach((client) => client.disconnect());
    start.one = original;
    await phone.close();
    await stop();
  }
});
