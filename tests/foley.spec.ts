import { memberName } from "./fixtures/nickname.ts";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { foley } from "../web/foley-atlas.ts";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { createApp } from "../server/app.ts";

const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const atlas = Object.values(foley).flat();

test("confirmed live rolls play separate natural takes, with no loading on mute and no replay after reconnect", async ({
  page: host,
  browser,
}) => {
  const inviteCode = randomBytes(32).toString("base64url");
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: inviteCode,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  if (!addr || typeof addr !== "object") throw Error("fixture listen");
  const origin = "http://127.0.0.1:" + addr.port;
  const guest = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const load: string[] = [],
    mutedLoad: string[] = [];
  host.on("request", (r) => {
    if (r.url().includes("table-foley")) load.push(r.url());
  });
  guest.on("request", (r) => {
    if (r.url().includes("table-foley")) mutedLoad.push(r.url());
  });
  // Host has opted in previously, but even an enabled preference does not grant autoplay.
  await host.addInitScript(() => {
    localStorage.setItem("hanpan.sfx", "on");
    const entries: number[][] = [];
    Object.assign(window, { playedFoley: entries });
    const original = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (
      when = 0,
      offset = 0,
      duration?: number,
    ) {
      if (this.buffer)
        entries.push([offset, duration || 0, this.playbackRate.value]);
      return original.call(this, when, offset, duration);
    };
  });
  const played = () =>
    host.evaluate(
      () => (window as unknown as { playedFoley: number[][] }).playedFoley,
    );
  try {
    const signup = await host.request.post(origin + "/api/register", {
      headers: { Origin: origin },
      data: {
        username: "foley_host",
        password: "motion and careful foley",
        inviteCode,
      },
    });
    expect(signup.status()).toBe(201);
    await host.goto(origin);
    expect(load).toEqual([]);
    await btn(host, "요트 다이스 2–6인").click();
    await memberName(host, "솔");
    await host
      .getByRole("dialog")
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await expect(host.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
    await guest.goto(host.url());
    await guest.getByLabel("닉네임").fill("별");
    await btn(guest, "입장하기").tap();
    expect(await played()).toEqual([]);
    const asset = host.waitForResponse((r) => r.url().includes("table-foley"));
    await btn(host, "게임 시작").click();
    const response = await asset;
    expect(response.ok()).toBe(true);
    expect(mutedLoad).toEqual([]);
    expect(await played()).toEqual([]);
    await btn(host, "주사위 굴리기").click();
    await expect.poll(async () => (await played()).length).toBe(1);
    await btn(host, "다시 굴리기").click();
    await expect.poll(async () => (await played()).length).toBe(2);
    const [first, second] = await played();
    for (const [offset, seconds, rate] of [first, second]) {
      expect(foley.roll).toContainEqual([offset, seconds]);
      expect(rate).toBeGreaterThanOrEqual(0.974);
      expect(rate).toBeLessThanOrEqual(1.026);
    }
    expect(first[0]).not.toEqual(second[0]);
    expect(load).toHaveLength(1);
    expect(mutedLoad).toEqual([]);
    const url = response.url();
    const decoded = await host.evaluate(
      async ({ url, atlas }) => {
        const ctx = new AudioContext();
        const buffer = await ctx.decodeAudioData(
          await (await fetch(url, { cache: "force-cache" })).arrayBuffer(),
        );
        const samples = buffer.getChannelData(0);
        const peaks = atlas.map(([start, dur]) => {
          let peak = 0,
            quietSquare = 0,
            quietCount = 0;
          const i0 = Math.round(start * buffer.sampleRate),
            i1 = Math.round((start + dur) * buffer.sampleRate);
          for (let i = i0; i < i1; i++)
            peak = Math.max(peak, Math.abs(samples[i]));
          // Ignore the edge of an MP3 frame, but require a quiet separator between every take.
          for (
            let i = i1 + Math.round(0.011 * buffer.sampleRate);
            i < i1 + Math.round(0.034 * buffer.sampleRate);
            i++
          ) {
            if (i < samples.length) {
              quietSquare += samples[i] ** 2;
              quietCount++;
            }
          }
          return { peak, guard: Math.sqrt(quietSquare / quietCount) };
        });
        await ctx.close();
        return {
          peak: Math.max(...peaks.map((p) => p.peak)),
          min: Math.min(...peaks.map((p) => p.peak)),
          guard: Math.max(...peaks.map((p) => p.guard)),
          channels: buffer.numberOfChannels,
        };
      },
      { url, atlas },
    );
    expect(decoded.channels).toBe(1);
    expect(decoded.peak).toBeLessThan(0.35);
    expect(decoded.min).toBeGreaterThan(0.04);
    expect(decoded.guard).toBeLessThan(0.005);
    await host.reload();
    await expect(host.locator("[data-game=yacht]").first()).toBeVisible();
    expect(await played()).toEqual([]);
    await btn(host, "효과음 끄기").click();
    await btn(host, "다시 굴리기").click();
    await expect(btn(host, "다시 굴리기")).toHaveCount(0);
    expect(await played()).toEqual([]);
    expect(mutedLoad).toEqual([]);
    console.log("Decoded foley atlas", decoded);
  } finally {
    await guest.close();
    stop();
    server.close();
  }
});

test("browser without Web Audio still plays a full input with zero foley requests", async ({
  page,
}) => {
  const sounds: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("table-foley")) sounds.push(r.url());
  });
  await page.addInitScript(() => {
    Object.defineProperty(window, "AudioContext", { value: undefined });
  });
  await page.goto("http://127.0.0.1:4318/debug");
  await btn(page, "게임 시작").click();
  await btn(page, "효과음 켜기").click();
  await btn(page, "주사위 굴리기").click();
  await expect(page.locator(".dice [data-result-face]")).toHaveCount(5);
  expect(sounds).toEqual([]);
});
