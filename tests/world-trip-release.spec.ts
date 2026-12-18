import { chooseOption } from "./table-select-driver.ts";
import { memberName } from "./fixtures/nickname.ts";
import { expect, test } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import express from "express";
import { createApp } from "../server/app.ts";
import { openDatabase } from "../server/database.ts";

test.use({
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--disable-webgl", "--disable-gpu"],
  },
  viewport: { width: 1280, height: 720 },
});

test("World Trip appears once in the lobby, archive profile and live waiting-room picker", async ({
  page,
}) => {
  test.setTimeout(85000);
  const directory = mkdtempSync(join(tmpdir(), "world-trip-browser-release-"));
  const path = join(directory, "scores.db");
  const inviteCode = randomBytes(32).toString("base64url");
  const username = "world_release";
  const { app, server, stop } = createApp({
    dbPath: path,
    signupInviteCode: inviteCode,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("No fixture listener");
  const origin = "http://127.0.0.1:" + address.port;
  const worldRequests: string[] = [];
  page.on("request", (req) => {
    const path = new URL(req.url()).pathname;
    if (/\/assets\/(?:night-market-world|three\.module)/.test(path))
      worldRequests.push(path);
  });
  try {
    const registration = await page.request.post(origin + "/api/register", {
      headers: { Origin: origin },
      data: {
        username,
        inviteCode,
        password: "synthetic world-trip test passphrase",
      },
    });
    expect(registration.status()).toBe(201);
    const store = openDatabase(path);
    try {
      const user = store.findUser(username);
      if (!user) throw new Error("Fixture user not found");
      const archived = new DatabaseSync(path);
      try {
        archived
          .prepare("INSERT INTO matches VALUES (?,?,?)")
          .run("before", "market", 1000);
        archived
          .prepare("INSERT INTO results VALUES (?,?,?)")
          .run("before", user.id, "win");
      } finally {
        archived.close();
      }
      store.record({
        id: "after",
        game: "world-trip",
        endedAt: 2000,
        players: [{ userId: user.id, outcome: "draw" }],
      });
    } finally {
      store.close();
    }
    await page.bringToFront();
    await page.goto(origin, { waitUntil: "domcontentloaded" });
    await expect(
      page.getByRole("button", { name: "세계일주 2–5인", exact: true }),
    ).toHaveCount(1);
    await expect(page.locator(".shelfItem[data-game=market]")).toHaveCount(0);
    await page.getByRole("button", { name: "내 전적", exact: true }).click();
    const profile = page.getByRole("dialog", { name: "내 전적", exact: true });
    await profile.getByRole("tab",{name:"게임별 기록"}).click();
    await chooseOption(profile
      .getByLabel("게임", { exact: true })
      , "world-trip");
    const archive = profile.locator(".rankLegacy");
    await expect(archive.locator("summary")).toHaveText(
      "세계일주 이전 전적 2판",
    );
    await archive.locator("summary").click();
    await expect(
      archive.getByText("1승 1무 0패", { exact: true }),
    ).toBeVisible();
    await expect(archive.getByText("20 XP", { exact: true })).toBeVisible();
    await expect(profile.getByText(/누적 0 XP/)).toBeVisible();
    await expect(profile.getByText("골목 상권")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await page
      .getByRole("button", { name: "요트 다이스 2–6인", exact: true })
      .click();
    const edition = page.getByRole("dialog", {
      name: "요트 다이스",
      exact: true,
    });
    await memberName(page, "테스트용");
    await edition
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    const waiting = page.locator(".roomStage[data-phase=waiting]");
    await expect(
      waiting.getByRole("heading", { name: "요트 다이스", exact: true }),
    ).toBeVisible();
    const code = waiting.locator(".copy b");
    await expect(code).toHaveText(/^[A-Z2-9]{6}$/);
    const originalCode = await code.textContent();
    await waiting
      .getByRole("button", { name: "게임 변경", exact: true })
      .click();
    const picker = page.getByRole("dialog", {
      name: "게임 고르기",
      exact: true,
    });
    await expect(
      picker.getByRole("button", { name: "세계일주 · 2–5인", exact: true }),
    ).toHaveCount(1);
    await expect(picker.getByRole("button", { name: /골목 상권/ })).toHaveCount(
      0,
    );
    await picker
      .getByRole("button", { name: "세계일주 · 2–5인", exact: true })
      .click();
    await expect(
      waiting.getByRole("heading", { name: "세계일주", exact: true }),
    ).toBeVisible();
    await expect(waiting.locator("[data-waiting-table]")).toHaveAttribute(
      "data-waiting-table",
      "5",
    );
    await expect(code).toHaveText(originalCode!);
    await expect(
      waiting.getByRole("button", { name: "친구 초대", exact: true }),
    ).toHaveCount(0);
    await expect(
      waiting.getByRole("button", { name: /빈 자리 2.*친구 초대/ }),
    ).toBeVisible();
    await expect(
      waiting.getByRole("button", { name: "초대 링크 복사", exact: true }),
    ).toBeVisible();
    const rules = waiting.getByRole("button", {
      name: "게임 방법",
      exact: true,
    });
    await rules.click();
    const reader = page.getByRole("dialog", { name: "세계일주", exact: true });
    await expect(reader).toContainText("6,000,000원");
    await expect(reader).toContainText("440,000원");
    await page.keyboard.press("Escape");
    await expect(rules).toBeFocused();
    expect(worldRequests).toEqual([]);
  } finally {
    await page.close();
    await stop();
    rmSync(directory, { recursive: true, force: true });
  }
});
