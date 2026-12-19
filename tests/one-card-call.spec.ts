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
  test(`One Card ${count} seats: declaration on PC normal/fullscreen, off-turn first call`, async ({
    browser,
  }, info) => {
    test.setTimeout(90000);
    const prior = start.one;
    start.one = (names) => {
      const g = new Shed(names, true);
      g.hands = names.map((_, i) => (i === 0 ? [4, 5] : [13 + i, 26 + i]));
      g.stock = [40, 41, 42];
      g.discard = [3];
      g.suit = 0;
      g.act(0, "card:4");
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
        await new Promise<void>((resolve,reject)=>{s.once("connect",resolve);s.once("connect_error",reject)});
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
        await expect(page.locator(".oneCallRace button")).toBeVisible({
          timeout: 30000,
        });
        await expect(page.locator(".oneCallRace button")).toBeInViewport({
          ratio: 1,
        });
      }
      const actor = count === 3 ? pages[2] : pages[0];
      for (const size of [
        { width: 1280, height: 720 },
        { width: 1920, height: 1080 },
      ]) {
        await actor.setViewportSize(size);
        await expect(actor.locator(".oneCallRace button")).toBeInViewport({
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
        await expect(actor.locator(".oneCallRace button")).toBeInViewport({
          ratio: 1,
        });
        await actor.screenshot({
          path: info.outputPath(`${count}-${size.width}-full.png`),
        });
        await expect(actor.locator(".hand .paper").first()).toBeInViewport({ratio:0.99});
        await actor.getByRole("button",{name:"전체 화면 종료",exact:true}).click();
        await expect(actor.locator(".roomStage")).toHaveAttribute("data-fullscreen","normal");
      }
      await actor.locator(".oneCallRace button").click();
      for (const p of pages) {
        await expect(p.locator(".oneCallRace")).toHaveCount(0);
        await expect(p.locator(".oneCallReceipt")).toContainText(
          count === 3 ? "+1장" : "세이프",
        );
      }
      await pages[1].reload();
      await expect(pages[1].locator(".oneCallRace")).toHaveCount(0);
      await expect(pages[1].locator(".shedScene")).toBeVisible();
    } finally {
      for (const p of pages) await p.close();
      for (const s of sockets) s.close();
      await stop();
      start.one = prior;
    }
  });
