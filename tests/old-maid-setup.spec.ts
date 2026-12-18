import { expect, test, type Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { io, type Socket } from "socket.io-client";
import express from "express";
import { createApp } from "../server/app.ts";
import {
  cardName,
  type Down,
  type Reply,
  type Request,
  type Snapshot,
  type Up,
} from "../shared/games.ts";

test.use({
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--no-sandbox", "--disable-webgl", "--disable-gpu"],
  },
});

async function setup() {
  const inviteCode = randomBytes(32).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: inviteCode,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Local browser fixture did not bind");
  return {
    origin: "http://127.0.0.1:" + address.port,
    inviteCode,
    close: async () => {
      server.closeAllConnections();
      await stop();
    },
  };
}
async function wire(origin: string, cookie?: string) {
  const socket: Socket<Down, Up> = io(origin, {
    transports: ["websocket"],
    reconnection: false,
    forceNew: true,
    extraHeaders: { Origin: origin, ...(cookie ? { Cookie: cookie } : {}) },
  });
  let latest: Snapshot | undefined;
  socket.on("state", (value) => {
    latest = value;
  });
  await new Promise<void>((resolve, reject) => {
    socket.once("connect", resolve);
    socket.once("connect_error", reject);
  });
  return {
    send: (m: Request): Promise<Reply> =>
      socket.timeout(7500).emitWithAck("request", m),
    state: () => latest,
    close: () => socket.close(),
  };
}
async function account(fixture: Awaited<ReturnType<typeof setup>>) {
  const reply = await fetch(fixture.origin + "/api/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: fixture.origin },
    body: JSON.stringify({
      username: "maid_order_fixture",
      password: "test-only secure phrase",
      inviteCode: fixture.inviteCode,
    }),
  });
  expect(reply.status, reply.ok ? undefined : await reply.text()).toBe(201);
  const cookie = reply.headers
    .getSetCookie()
    .map((c) => c.split(";", 1)[0])
    .join("; ");
  expect(
    (
      await fetch(fixture.origin + "/api/account/nickname", {
        method: "POST",
        headers: {
          Origin: fixture.origin,
          Cookie: cookie,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ displayName: "솔" }),
      })
    ).status,
  ).toBe(200);
  return cookie;
}
async function seed(fixture: Awaited<ReturnType<typeof setup>>, count = 3) {
  const cookie = await account(fixture);
  const a = await wire(fixture.origin, cookie);
  const created = await a.send({ kind: "create", game: "oldmaid", name: "솔" });
  expect(created.error).toBeUndefined();
  const code = created.code!;
  const clients = [a],
    seats = [created];
  for (let i = 1; i < count; i++) {
    const client = await wire(fixture.origin);
    const seat = await client.send({
      kind: "join",
      code,
      name: ["솔", "달", "별", "꽃"][i],
    });
    expect(seat.error).toBeUndefined();
    clients.push(client);
    seats.push(seat);
  }
  return { code, cookie, clients, seats };
}

const rack = (page: Page) => page.locator(".maidOwnSlot");
const center = (page: Page) => page.locator(".maidStage");
const tokenSeat = (page: Page, origin: string, code: string, token: string) =>
  page.addInitScript(
    ({ origin, code, token }) => {
      if (location.origin === origin && !sessionStorage.getItem("hanpan.seat"))
        sessionStorage.setItem("hanpan.seat", JSON.stringify({ code, token }));
    },
    { origin, code, token },
  );
const ownCard = (page: Page, slot: number, face: number) =>
  page.getByRole("button", {
    name: slot + "번째 내 카드 · " + cardName(face),
    exact: true,
  });
const pick = (page: Page, n: number) =>
  page.getByRole("button", { name: n + "번째 뒷면 뽑기", exact: true });

for (const count of [3, 4])
  test(`Old Maid ${count} real PCs: manual initial pairs, public pile, private shuffle, resume and normal fan`, async ({
    browser,
  }, info) => {
    test.setTimeout(180000);
    const app = await setup();
    const pages: Page[] = [];
    const sockets: Awaited<ReturnType<typeof wire>>[] = [];
    const states = new Map<Page, Snapshot>();
    try {
      const { code, cookie, clients, seats } = await seed(app, count);
      sockets.push(...clients);
      const host = clients[0];
      await expect.poll(() => host.state()?.players.length).toBe(count);
      expect(
        (await host.send({ kind: "start", rev: host.state()!.rev })).error,
      ).toBeUndefined();
      await expect
        .poll(() =>
          clients.every((c) => c.state()?.table?.maid?.phase === "prepare"),
        )
        .toBe(true);
      const all = clients.flatMap((c) => c.state()!.table!.hand!);
      expect(all.length).toBe(53);
      expect(new Set(all).size).toBe(53);
      const lengths = clients.map((c) => c.state()!.table!.hand!.length);
      expect(Math.max(...lengths) - Math.min(...lengths)).toBeLessThanOrEqual(
        1,
      );
      // Real simultaneous room revisions: each own-hand pair is valid independently.
      const pending = clients
        .map((c, i) => ({ c, i, s: c.state()! }))
        .filter((v) => v.s.table!.moves.length)
        .slice(0, 2);
      const replies = await Promise.all(
        pending.map(({ c, s }) =>
          c.send({ kind: "move", rev: s.rev, key: s.table!.moves[0].key }),
        ),
      );
      expect(replies.every((r) => !r.error)).toBe(true);
      for (let i = 0; i < count; i++) {
        const page = await browser.newPage({
          viewport:
            count === 4
              ? { width: 1280, height: 720 }
              : { width: 1440, height: 900 },
          reducedMotion: "reduce",
        });
        pages.push(page);
        const capture = (payload: string) => {
          for (const raw of payload.split("\x1e"))
            if (raw.startsWith('42["state",'))
              states.set(page, JSON.parse(raw.slice(2))[1]);
        };
        page.on("websocket", (ws) =>
          ws.on("framereceived", ({ payload }) => capture(payload.toString())),
        );
        page.on("response", (response) => {
          if (
            response.url().includes("/socket.io/") &&
            response.request().method() === "GET"
          )
            void response
              .text()
              .then(capture)
              .catch(() => {});
        });
        if (i === 0)
          await page.context().addCookies(
            cookie.split("; ").map((row) => {
              const a = row.indexOf("=");
              return {
                name: row.slice(0, a),
                value: row.slice(a + 1),
                url: app.origin,
                httpOnly: true,
              };
            }),
          );
        await page.addInitScript(() => {
          const proof: number[] = [];
          (window as unknown as { maidFlights: number[] }).maidFlights = proof;
          new MutationObserver((records) =>
            records.forEach((r) =>
              r.addedNodes.forEach((node) => {
                if (node instanceof Element && node.matches(".maidPairFlight"))
                  proof.push(Number(node.getAttribute("data-discard-seq")));
              }),
            ),
          ).observe(document, { subtree: true, childList: true });
        });
        await tokenSeat(page, app.origin, code, seats[i].token!);
        await page.goto(app.origin + "/?room=" + code, {
          waitUntil: "domcontentloaded",
        });
        await expect(center(page)).toBeVisible({ timeout: 30000 });
        await expect
          .poll(() => states.get(page)?.table?.maid?.phase)
          .toBe("prepare");
        await expect(page.locator(".maidPairFlight")).toHaveCount(0); // no old replay on mount
        await expect(page.locator(".maidPairTray")).toBeInViewport({
          ratio: 0.95,
        });
        await expect(rack(page).last()).toBeInViewport({ ratio: 0.95 });
        if (count === 3) {
          await page.setViewportSize({ width: 1280, height: 720 });
          await expect(rack(page).last()).toBeInViewport({ ratio: 0.95 });
          await page.setViewportSize({ width: 1440, height: 900 });
        }
      }
      const first = pages.find(
        (p) => states.get(p)!.table!.maid!.pairs.length,
      )!;
      const t = states.get(first)!.table!,
        before = [...t.hand!].sort((a, b) => a - b),
        oldKey = t.maid!.shuffleKey;
      await first
        .getByRole("button", { name: "내 패 섞기", exact: true })
        .click();
      await expect
        .poll(() => states.get(first)?.table?.maid?.shuffleKey)
        .not.toBe(oldKey);
      expect(
        [...states.get(first)!.table!.hand!].sort((a, b) => a - b),
      ).toEqual(before);
      const resumedHand = [...states.get(first)!.table!.hand!];
      await first.reload();
      await expect(center(first)).toBeVisible();
      for (const [i, card] of resumedHand.entries())
        await expect(ownCard(first, i + 1, card)).toBeVisible();
      await expect(first.locator(".maidPairFlight")).toHaveCount(0);
      for (const page of pages)
        await page.emulateMedia({ reducedMotion: "no-preference" });
      let dragDone = false,
        clicksDone = false,
        sequence = states.get(first)!.table!.maid!.discards.length;
      for (let safety = 0; safety < 30; safety++) {
        const page = pages.find(
          (p) =>
            states.get(p)?.table?.maid?.phase === "prepare" &&
            states.get(p)!.table!.maid!.pairs.length,
        );
        if (!page) break;
        const table = states.get(page)!.table!,
          match = table.maid!.pairs[0];
        const [a, b] = match.slots;
        const ca = table.hand![a],
          cb = table.hand![b];
        await page.bringToFront();
        if (!dragDone) {
          await ownCard(page, a + 1, ca).dragTo(page.locator(".maidPairTray"));
          await expect(page.locator(".maidPairTray")).toContainText(
            cardName(ca),
          );
          await ownCard(page, b + 1, cb).dragTo(page.locator(".maidPairTray"));
          dragDone = true;
        } else {
          await ownCard(page, a + 1, ca).press("Enter");
          await ownCard(page, b + 1, cb).press("Enter");
          await page
            .getByRole("button", { name: "한 쌍 버리기", exact: true })
            .press("Enter");
          clicksDone = true;
        }
        sequence++;
        for (const p of pages)
          await expect
            .poll(() => states.get(p)?.table?.maid?.discards.length)
            .toBe(sequence);
        for (const p of pages) {
          const pair = states.get(p)!.table!.maid!.discards.at(-1)!;
          expect(pair.cards).toEqual([ca, cb]);
          expect(pair.seq).toBe(sequence);
          expect(
            states.get(p)!.table!.stats.every((v) => v.cards === undefined),
          ).toBe(true);
          await expect(p.locator(".maidPublicPile")).toHaveAttribute(
            "data-discard-count",
            String(sequence * 2),
          );
        }
        if (sequence === pending.length + 1) {
          const observer = pages.find((p) => p !== page)!;
          await observer.bringToFront();
          await observer.screenshot({
            path: info.outputPath(`oldmaid-${count}-public-pile.png`),
          });
          await page.bringToFront();
          await page.screenshot({
            path: info.outputPath(`oldmaid-${count}-manual-pairs.png`),
          });
        }
      }
      expect(dragDone && clicksDone).toBe(true);
      for (const page of pages) {
        const flights = await page.evaluate(
          () => (window as unknown as { maidFlights: number[] }).maidFlights,
        );
        expect(flights).toEqual(
          Array.from(
            { length: sequence - pending.length },
            (_, i) => pending.length + i + 1,
          ),
        );
        expect(new Set(flights).size).toBe(flights.length);
        await page.emulateMedia({ reducedMotion: "reduce" });
      }
      for (const page of pages)
        await expect
          .poll(() => states.get(page)?.table?.maid?.phase)
          .toBe("draw");
      const player = pages.find((p) => states.get(p)!.table!.moves.length)!;
      const state = states.get(player)!,
        holder = pages[state.table!.maid!.target];
      await expect(
        holder.getByRole("button", { name: "내 패 섞기", exact: true }),
      ).toBeDisabled();
      await expect(center(player).locator(".maidFan [data-rank]")).toHaveCount(
        0,
      );
      const countBefore = state.table!.maid!.count;
      await player.bringToFront();
      await pick(player, 1).click();
      await expect(player.locator(".privateReceipt")).toBeVisible();
      await expect
        .poll(() => states.get(holder)?.table?.hand?.length)
        .toBe(countBefore - 1);
      await player
        .getByRole("button", { name: "전체 화면", exact: true })
        .click();
      await expect(player.locator(".roomStage.immersive")).toHaveCount(1);
      await expect(center(player)).toBeInViewport({ ratio: 0.95 });
      await expect(rack(player).last()).toBeInViewport({ ratio: 0.95 });
      await player.screenshot({
        path: info.outputPath(`oldmaid-${count}-fullscreen.png`),
      });
    } finally {
      await Promise.all(pages.map((p) => p.close()));
      sockets.forEach((s) => s.close());
      await app.close();
    }
  });

test("Old Maid solo preview bots finish their own setup and the result shortcut handles both phases", async ({
  browser,
}) => {
  const { createServer } = await import("vite");
  const { prepareOldMaid } = await import("./old-maid-input.ts");
  const vite = await createServer({
    server: { host: "127.0.0.1", port: 0 },
    logLevel: "error",
  });
  await vite.listen();
  const address = vite.httpServer!.address();
  if (!address || typeof address === "string")
    throw new Error("Preview fixture did not bind");
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  try {
    await page.goto(`http://127.0.0.1:${address.port}/debug`);
    await page.getByLabel("미리볼 게임").selectOption("oldmaid");
    await page.getByRole("button", { name: "게임 시작", exact: true }).click();
    await expect(
      page.locator('.maidReadySeats [data-ready="true"]'),
    ).toHaveCount(2, { timeout: 20000 });
    await prepareOldMaid([page]);
    await expect(page.locator(".maidStage")).toHaveAttribute(
      "data-preparing",
      "false",
    );
    await page
      .getByRole("button", { name: "결과까지 진행", exact: true })
      .click();
    await expect(page.locator(".matchFinish")).toBeVisible();
  } finally {
    await page.close();
    await vite.close();
  }
});
