import { test, expect, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import type { Socket as TcpSocket } from "node:net";
import express from "express";
import sharp from "sharp";
import { io, type Socket } from "socket.io-client";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Stud } from "../server/stud.ts";
import type { Request, Reply } from "../shared/games.ts";

const viewport = { width: 1440, height: 900 };
test.use({
  viewport,
  actionTimeout: 12000,
  reducedMotion: "reduce",
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--disable-webgl", "--disable-gpu"],
  },
});
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
for (const game of ["one", "stud"] as const)
  test(
    "two real PC seats keep their identities from lobby to " + game,
    async ({ page, browser }, info) => {
      test.setTimeout(90000);
      const regular = start.stud;
      if (game === "stud")
        start.stud = (names) => {
          const g = new Stud(names);
          // Real seventh-street action/settlement on a known, non-overlapping deal.
          g.hands = [
            [12, 25, 26, 47, 19, 4, 27],
            [38, 51, 37, 48, 20, 5, 28],
          ];
          g.street = 7;
          g.pending = new Set([0, 1]);
          g.turn = 1;
          g.paid = [0, 0];
          g.chips = [1, 1];
          g.committed = [39, 39];
          return g;
        };
      const inviteCode = randomBytes(30).toString("base64url");
      const { app, server, stop } = createApp({
        dbPath: ":memory:",
        signupInviteCode: inviteCode,
      });
      // Own every connection to this ephemeral listener, including upgraded
      // sockets and browser preconnects left over from reloading the result.
      const connections = new Set<TcpSocket>();
      server.on("connection", socket => {
        connections.add(socket);
        socket.once("close", () => connections.delete(socket));
      });
      app.use(express.static("dist"));
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const addr = server.address();
      if (!addr || typeof addr === "string") throw Error("listener");
      const origin = "http://127.0.0.1:" + addr.port;
      const peer = await browser.newPage({ viewport, reducedMotion: "reduce" });
      const sockets: Socket[] = [];
      const errors: string[] = [];
      try {
        const names = ["두부집", "두부밥"],
          seats: Reply[] = [],
          urls: string[] = [];
        for (const [i, p] of [page, peer].entries()) {
          p.on("pageerror", (e) => errors.push(e.message));
          const registration = await fetch(origin + "/api/register", {
            method: "POST",
            headers: { Origin: origin, "Content-Type": "application/json" },
            body: JSON.stringify({
              username: "pcseat_" + i,
              password: "local pc fixture password",
              inviteCode,
            }),
          });
          expect(registration.status).toBe(201);
          const cookie = registration.headers
            .get("set-cookie")!
            .split(";", 1)[0];
          const [name, value] = cookie.split("=", 2);
          await p
            .context()
            .addCookies([
              { url: origin, name, value, httpOnly: true, sameSite: "Strict" },
            ]);
          const nickname = await p.request.post(origin + "/api/account/nickname", {
            headers: { Origin: origin }, data: { displayName: names[i] },
          });
          expect(nickname.status()).toBe(200);
          // One Card: two different portraits; Stud: a portrait and the default silhouette.
          if (i === 0 || game === "one") {
            // Original, non-personal test portraits (a sunset and a mountain).
            const art = i
              ? '<rect width="96" height="96" fill="#163c53"/><circle cx="72" cy="27" r="14" fill="#f1d69e"/><path d="M0 75 28 34 60 83 78 52 96 78v18H0Z" fill="#aadbbd"/><path d="m17 50 11-16 10 15-10-6Z" fill="white"/>'
              : '<rect width="96" height="96" fill="#924636"/><circle cx="47" cy="40" r="23" fill="#f4c775"/><path d="M0 59Q23 48 47 61t49-1v36H0Z" fill="#294e53"/><path d="M0 74q22-11 48 0t48 0" fill="none" stroke="#9bd0c5" stroke-width="6"/>';
            const png = await sharp(
              Buffer.from(
                '<svg width="96" height="96" xmlns="http://www.w3.org/2000/svg">' +
                  art +
                  "</svg>",
              ),
            )
              .png()
              .toBuffer();
            const res = await p.request.post(origin + "/api/account/avatar", {
              headers: { Origin: origin, "Content-Type": "image/png" },
              data: png,
            });
            expect(res.status()).toBe(200);
            urls[i] = (await res.json()).avatar;
          }
          const socket = io(origin, {
            forceNew: true,
            transports: ["websocket"],
            extraHeaders: { Origin: origin, Cookie: cookie },
          });
          sockets.push(socket);
          const req: Request = i
            ? { kind: "join", code: seats[0].code, name: names[i] }
            : { kind: "create", game, name: names[i] };
          const seat: Reply = await socket
            .timeout(10000)
            .emitWithAck("request", req);
          expect(seat.error).toBeUndefined();
          seats.push(seat);
        }
        for (const [i, p] of [page, peer].entries()) {
          await p.addInitScript(
            ({ origin, seat }) => {
              if (
                location.origin === origin &&
                !sessionStorage.getItem("hanpan.seat")
              )
                sessionStorage.setItem("hanpan.seat", JSON.stringify(seat));
            },
            { origin, seat: { code: seats[i].code, token: seats[i].token } },
          );
          await p.bringToFront();
          await p.goto(origin + "/?room=" + seats[0].code, {
            waitUntil: "domcontentloaded",
          });
          await expect(p.locator(".roomStage")).toHaveAttribute(
            "data-phase",
            "waiting",
            { timeout: 30000 },
          );
          for (const [j, url] of urls.entries())
            await expect(
              p.locator('[data-waiting-seat="' + j + '"] .seatAvatarPhoto'),
            ).toHaveAttribute("src", url);
        }
        sockets.forEach((s) => s.close());
        await page.bringToFront();
        await button(page, "게임 시작").click();
        for (const p of [page, peer]) {
          await p.bringToFront();
          for (const [j, name] of names.entries()) {
            const token = p.locator(
              '[data-play-seat-avatar][data-seat-token="' + j + '"]',
            );
            await expect(token).toBeVisible();
            await expect(
              token.locator("..").getByText(name, { exact: true }),
            ).toBeVisible();
            expect((await token.textContent())!.trim()).toBe("");
            if (urls[j]) {
              const photo = token.locator("img");
              await expect(photo).toHaveAttribute("src", urls[j]);
              await expect
                .poll(() =>
                  photo.evaluate(
                    (img: HTMLImageElement) =>
                      img.complete &&
                      img.naturalWidth === 256 &&
                      img.getBoundingClientRect().width >= 24,
                  ),
                )
                .toBe(true);
            } else {
              await expect(token).toHaveAttribute("data-avatar-kind", "person");
              await expect(token.locator("svg")).toBeVisible();
            }
          }
          const turnToken = p.locator(
            ".seatTurn [data-play-seat-avatar], .selfActive [data-play-seat-avatar]",
          );
          await expect(turnToken).toHaveCount(1);
          await expect(turnToken).toHaveCSS("outline-style", "solid");
        }
        if (game === "one") {
          await page.bringToFront();
          expect(urls[0]).not.toBe(urls[1]);
          await page.screenshot({
            path: info.outputPath("one-two-identities-1440.png"),
          });
        } else {
          await button(peer, "올인 · 1칩").click();
          await page.bringToFront();
          await button(page, "전체 화면").click();
          await expect(page.locator(".roomStage")).toHaveAttribute(
            "data-fullscreen",
            "native",
          );
          await button(page, "올인 콜 1칩").click();
          for (const p of [page, peer]) {
            const dlg = p.getByRole("dialog", { name: "게임 결과" });
            await expect(dlg).toBeVisible();
            await expect(
              dlg.getByText("K 원 페어 동률 · 첫 번째 키커 비교"),
            ).toBeVisible();
            await expect(dlg.locator(".studCompare")).toHaveText(
              /A 두부집\s*>\s*Q 두부밥/,
            );
            for (const name of names)
              await expect(
                dlg
                  .getByRole("group", { name: name + "의 베스트 5" })
                  .getByRole("img"),
              ).toHaveCount(5);
            const identity = dlg.locator("[data-you] .finishPlayer");
            expect(
              await identity.evaluate((el) => {
                const name = el
                  .querySelector("strong")!
                  .getBoundingClientRect();
                return (
                  el.querySelector("small")!.getBoundingClientRect().left -
                  name.right
                );
              }),
            ).toBeLessThanOrEqual(10);
            await expect(dlg.locator(".finishScore")).toHaveText([
              "80칩 · 원 페어",
              "0칩 · 탈락",
            ]);
          }
          const dlg = page.getByRole("dialog", { name: "게임 결과" });
          for (const width of [1440, 1280, 1920]) {
            const height = width === 1280 ? 720 : width === 1440 ? 900 : 1080;
            if (width !== 1440) await page.setViewportSize({ width, height });
            const geometry = () =>
              dlg.evaluate((el) => {
                const rect = el.getBoundingClientRect();
                const footer = el
                  .querySelector(".finishTools")!
                  .getBoundingClientRect();
                return {
                  noHorizontalScroll: el.scrollWidth <= el.clientWidth,
                  centered:
                    Math.abs(rect.x + rect.width / 2 - innerWidth / 2) <= 2,
                  footerVisible: footer.bottom <= Math.min(rect.bottom, innerHeight),
                  topVisible: rect.top >= 0,
                  viewport: [innerWidth, innerHeight],
                  frame: [rect.x, rect.y, rect.width, rect.height],
                  footerBottom: footer.bottom,
                };
              });
            await expect(async () => {
              const measured = await geometry();
              expect(measured, JSON.stringify(measured)).toMatchObject({
                noHorizontalScroll: true,
                centered: true,
                footerVisible: true,
                topVisible: true,
              });
            }).toPass({ timeout: 5000 });
            if (width === 1440) {
              await dlg.screenshot({
                path: info.outputPath("stud-first-kicker-fullscreen-1440.png"),
              });
              await button(page, "결과 닫기").click();
              await button(page, "전체 화면 종료").click();
              await button(page, "결과 자세히 보기").click();
            }
          }
          await button(page, "결과 닫기").click();
          await expect(dlg).not.toBeVisible();
          await button(page, "결과 자세히 보기").click();
          await expect(dlg.locator(".studCompare")).toBeVisible();
          await button(page, "결과 닫기").click();
          await page.reload();
          await expect(button(page, "결과 자세히 보기")).toBeVisible();
          await expect(dlg).not.toBeVisible();
        }
        expect(errors).toEqual([]);
      } finally {
        sockets.forEach((s) => s.close());
        await peer.close();
        await page.close();
        for (const socket of connections) socket.destroy();
        await stop();
        server.close();
        start.stud = regular;
      }
    },
  );
