import { memberName } from "./fixtures/nickname.ts";
import { expect, test, type Locator } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import express from "express";
import { createApp } from "../server/app.ts";
import { catalog } from "../shared/games.ts";

const published = {
  "world-trip": /\/cover-world-trip-night-[^/]+\.webp$/,
  journey: /\/cover-journey-afternoon-[^/]+\.webp$/,
} as const;
type CoverId = keyof typeof published;
const ids = Object.keys(published) as CoverId[];

async function getPhoto(box: Locator, id: CoverId) {
  const photo = box.locator(`.gameJacket[data-game="${id}"] .jacketPhoto`);
  await expect(photo).toHaveAttribute("data-ready", "true", { timeout: 12000 });
  await expect(photo).toHaveAttribute("alt", "");
  const src = await photo.getAttribute("src");
  expect(src).toMatch(published[id]);
  expect(
    await photo.evaluate((p: HTMLImageElement) => [
      p.naturalWidth,
      p.naturalHeight,
    ]),
  ).toEqual([640, 427]);
  return src;
}

test("campaign art stays lazy and matches shelf, detail, and waiting on PC", async ({
  page,
}, info) => {
  const inviteCode = randomBytes(24).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: inviteCode,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("No test server address");
  const origin = `http://127.0.0.1:${address.port}`;
  const requests = new Set<string>();
  const errors: string[] = [];
  page.on("request", (request) =>
    requests.add(new URL(request.url()).pathname),
  );
  page.on("pageerror", (error) => errors.push(error.message));
  const collection = page.locator(".gameShelf");
  const rail = collection.locator(".collectionRail");
  const full = collection.getByRole("button", {
    name: "전체 보기",
    exact: true,
  });
  const tile = (id: CoverId) =>
    rail.locator(
      `.collectionEdition:has(.gameJacket[data-game="${id}"]) button.tile`,
    );
  try {
    await page.setViewportSize({ width: 1280, height: 720 });
    const signup = await page.request.post(origin + "/api/register", {
      headers: { Origin: origin },
      data: {
        username: "cover_host",
        password: "isolated local cover test",
        inviteCode,
      },
    });
    expect(signup.status()).toBe(201);
    // Use the actual account cookie, also reliably on Chromium's next navigation.
    const cookie = signup.headers()["set-cookie"].split(";")[0];
    const index = cookie.indexOf("=");
    await page
      .context()
      .addCookies([
        {
          url: origin,
          name: cookie.slice(0, index),
          value: cookie.slice(index + 1),
        },
      ]);
    await page.goto(origin, { waitUntil: "domcontentloaded" });
    await expect(page.getByText("연결됨", { exact: true })).toBeVisible({
      timeout: 15000,
    });
    await expect(page.locator(".clubPhoto img")).toBeVisible();
    await expect(
      rail.locator('.gameJacket[data-game="yacht"] img'),
    ).toHaveAttribute("data-ready", "true");
    expect(
      [...requests].filter((path) =>
        ids.some((id) => published[id].test(path)),
      ),
    ).toEqual([]);

    await collection
      .getByRole("button", { name: "보드", exact: true })
      .press("Enter");
    await rail.evaluate((node) =>
      node.scrollTo({ left: node.scrollWidth, behavior: "instant" }),
    );
    const seen = new Map<CoverId, string | null>();
    for (const id of ids) {
      await tile(id).scrollIntoViewIfNeeded();
      await expect(tile(id)).toHaveAccessibleName(new RegExp(catalog[id].name));
      seen.set(id, await getPhoto(rail, id));
    }
    for (const id of ids) await expect(tile(id)).toBeInViewport({ ratio: 0.7 });
    await collection.screenshot({
      path: info.outputPath("campaign-covers-1280.png"),
      timeout: 15000,
    });

    await page.setViewportSize({ width: 1440, height: 900 });
    await full.press("Enter");
    for (const id of ids) expect(await getPhoto(rail, id)).toBe(seen.get(id));
    await collection.screenshot({
      path: info.outputPath("campaign-covers-grid-1440.png"),
      timeout: 15000,
    });
    for (const id of ids) {
      await tile(id).focus();
      await page.keyboard.press("Enter");
      const dialog = page.getByRole("dialog", {
        name: catalog[id].name,
        exact: true,
      });
      expect(await getPhoto(dialog, id)).toBe(seen.get(id));
      if (id === "journey")
        await dialog.screenshot({
          path: info.outputPath("journey-cover-detail-1440.png"),
          timeout: 15000,
        });
      await page.keyboard.press("Escape");
      await expect(dialog).toHaveCount(0);
      await expect(tile(id)).toBeFocused();
    }

    await tile("world-trip").press("Enter");
    const detail = page.getByRole("dialog", {
      name: catalog["world-trip"].name,
      exact: true,
    });
    await memberName(page, "솔");
    await detail
      .getByRole("button", { name: "방 만들기", exact: true })
      .press("Enter");
    const room = page.locator(".waitingRoundTable");
    await expect(room).toBeVisible({ timeout: 15000 });
    expect(await getPhoto(room.locator(".waitingPackage"), "world-trip")).toBe(
      seen.get("world-trip"),
    );
    await page
      .getByRole("button", { name: "게임 변경", exact: true })
      .press("Enter");
    const picker = page.getByRole("dialog", {
      name: "게임 고르기",
      exact: true,
    });
    const newGame = picker.getByRole("button", { name: /^인생 여정 · 2–6인/ });
    await newGame.scrollIntoViewIfNeeded();
    expect(await getPhoto(newGame, "journey")).toBe(seen.get("journey"));
    await newGame.press("Enter");
    await expect(picker).toHaveCount(0);
    expect(await getPhoto(room.locator(".waitingPackage"), "journey")).toBe(
      seen.get("journey"),
    );

    expect(
      [...requests].filter((path) =>
        ids.some((id) => published[id].test(path)),
      ),
    ).toHaveLength(2);
    expect(
      [...requests].some((path) =>
        /\/(cover-market|journey-start)[^/]*\.webp$/.test(path),
      ),
    ).toBe(false);
    expect(errors).toEqual([]);
  } finally {
    await stop();
  }
});
