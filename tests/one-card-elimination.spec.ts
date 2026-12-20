import { test, expect } from "@playwright/test";
import { once } from "node:events";
import { io } from "socket.io-client";
import express from "express";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Shed } from "../server/cards.ts";
import type { Request, Reply, Snapshot } from "../shared/games.ts";
test.use({
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--no-sandbox", "--disable-webgl", "--disable-gpu"],
  },
});
for (const count of [3, 6])
  test(`One Card ${count} seats: 20-card bust and spectator UI normal/fullscreen`, async ({
    browser,
  }, info) => {
    test.setTimeout(90000);
    const prior = start.one;
    start.one = (names) => {
      const g = new Shed(names, true);
      g.hands = names.map((_, i) =>
        i === 0
          ? Array.from({ length: 19 }, (_, j) => j)
          : [20 + i * 2, 21 + i * 2],
      );
      g.discard = [53];
      g.stock = Array.from({ length: 54 }, (_, i) => i).filter(
        (c) => ![...g.hands.flat(), 53].includes(c),
      );
      g.suit = 0;
      return g;
    };
    const inviteCode = "local-one-call-browser-invite-1234";
    const { app, server, stop } = createApp({
      dbPath: ":memory:",
      signupInviteCode: inviteCode,
    });
    app.use(express.static("dist"));
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const sockets: ReturnType<typeof io>[] = [];
    const pages: Awaited<ReturnType<typeof browser.newPage>>[] = [];
    try {
      const reg = await fetch(origin + "/api/register", {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({
          username: "one_call_host",
          password: "local browser test passphrase",
          inviteCode,
        }),
      });
      expect(reg.status).toBe(201);
      const cookie = reg.headers.get("set-cookie")!.split(";")[0];
      const clients = [];
      for (let i = 0; i < count; i++) {
        const s = io(origin, {
          forceNew: true,
          transports: ["websocket"],
          extraHeaders: {
            Origin: origin,
            ...(i === 0 ? { Cookie: cookie } : {}),
          },
        });
        sockets.push(s);
        let state: Snapshot;
        s.on("state", (v) => (state = v));
        await new Promise<void>((resolve, reject) => {
          s.once("connect", resolve);
          s.once("connect_error", reject);
        });
        clients.push({
          get state() {
            return state;
          },
          send: (m: Request) =>
            s.timeout(5000).emitWithAck("request", m) as Promise<Reply>,
        });
      }
      const created = await clients[0].send({
        kind: "create",
        game: "one",
        name: "솔",
      });
      const seats = [created];
      for (let i = 1; i < count; i++)
        seats.push(
          await clients[i].send({
            kind: "join",
            code: created.code!,
            name: `친구${i}`,
          }),
        );
      await clients[0].send({ kind: "sync" });
      expect(
        (await clients[0].send({ kind: "start", rev: clients[0].state.rev }))
          .error,
      ).toBeUndefined();
      for (const i of [0, 1, 2]) {
        const page = await browser.newPage({
          viewport: { width: 1280, height: 720 },
          reducedMotion: "reduce",
        });
        pages.push(page);
        if (i === 0) {
          const [name, ...v] = cookie.split("=");
          await page
            .context()
            .addCookies([{ name, value: v.join("="), url: origin }]);
        }
        await page.addInitScript(
          ({ code, token }) =>
            sessionStorage.setItem(
              "hanpan.seat",
              JSON.stringify({ code, token }),
            ),
          { code: created.code!, token: seats[i].token! },
        );
        await page.goto(origin + "/?room=" + created.code);
        await expect(page.locator(".shedScene")).toBeVisible({
          timeout: 30000,
        });
      }
      await pages[0]
        .getByRole("button", { name: "한 장 뽑기", exact: true })
        .click();
      await expect(pages[0].locator(".oneBustNotice")).toContainText(
        "20장 · 탈락",
      );
      for (const p of pages.slice(1)) {
        await expect(
          p.locator('.tableSeat[data-motion-seat="0"]'),
        ).toHaveAttribute("data-eliminated", "true");
        await expect(
          p.locator('.tableSeat[data-motion-seat="0"] .paper'),
        ).toHaveCount(0);
      }
      const actor = pages[0];
      for (const size of [
        { width: 1280, height: 720 },
        { width: 1920, height: 1080 },
      ]) {
        await actor.setViewportSize(size);
        await expect(actor.locator(".oneBustNotice")).toBeInViewport({
          ratio: 1,
        });
        await actor.screenshot({
          path: info.outputPath(`${count}-${size.width}-normal.png`),
        });
        const full = actor.getByRole("button", {
          name: "전체 화면",
          exact: true,
        });
        await full.click();
        await expect(actor.locator(".oneBustNotice")).toBeInViewport({
          ratio: 1,
        });
        await actor.screenshot({
          path: info.outputPath(`${count}-${size.width}-full.png`),
        });
        await expect(actor.locator(".hand .paper")).toHaveCount(0);
        await actor
          .getByRole("button", { name: "전체 화면 종료", exact: true })
          .click();
        await expect(actor.locator(".roomStage")).toHaveAttribute(
          "data-fullscreen",
          "normal",
        );
      }
      await pages[0].reload();
      await expect(pages[0].locator(".oneBustNotice")).toContainText(
        "20장 · 탈락",
      );
      await expect(pages[0].locator(".dock button")).toHaveCount(0);
      // A surviving player can keep taking real turns after the bust.
      await pages[1]
        .getByRole("button", { name: "한 장 뽑기", exact: true })
        .click();
      await expect(
        pages[2].getByRole("button", { name: "한 장 뽑기", exact: true }),
      ).toBeVisible();
    } finally {
      for (const p of pages) await p.close();
      for (const s of sockets) s.close();
      await stop();
      start.one = prior;
    }
  });
