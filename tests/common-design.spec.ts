import { test as base, expect, type Page } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { createApp } from "../server/app.ts";
import { catalog, ids } from "../shared/games.ts";

const test = base.extend<{ club: { url: string; invite: string } }>({
  club: async ({}, use) => {
    const invite = randomBytes(32).toString("base64url");
    const app = createApp({ dbPath: ":memory:", signupInviteCode: invite });
    app.app.use(express.static("dist"));
    app.server.listen(0, "127.0.0.1");
    await once(app.server, "listening");
    const address = app.server.address();
    if (!address || typeof address === "string") throw Error("fixture");
    try {
      await use({ url: `http://127.0.0.1:${address.port}`, invite });
    } finally {
      await app.stop();
    }
  },
});
const desktops = [
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
];
const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function stable(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await expect
    .poll(() =>
      page
        .locator("img")
        .evaluateAll((images) =>
          images.every(
            (image) =>
              (image as HTMLImageElement).loading === "lazy" ||
              (image as HTMLImageElement).complete,
          ),
        ),
    )
    .toBe(true);
}

test("record-first profile and compact waiting rail stay legible on PC", async ({
  page,
  club,
}, info) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  for (const size of desktops) {
    await page.setViewportSize(size);
    await page.goto(club.url);
    await expect(button(page, "오목 2인")).toBeAttached();
    await stable(page);
    await page.screenshot({ path: info.outputPath(`home-${size.width}.png`) });
    await button(page, "로그인").click();
    await expect(
      page.getByRole("heading", { name: "TABLE NO. 5 계정", exact: true }),
    ).toBeVisible();
    await expect(page.getByLabel("아이디", { exact: true })).toBeInViewport();
    await page.screenshot({ path: info.outputPath(`login-${size.width}.png`) });
    await page.keyboard.press("Escape");
  }
  expect(
    (
      await page.request.post(club.url + "/api/register", {
        headers: { Origin: club.url },
        data: {
          username: "design_review",
          password: "design review password",
          inviteCode: club.invite,
        },
      })
    ).status(),
  ).toBe(201);
  await page.reload();
  for (const size of desktops) {
    await page.setViewportSize(size);
    await button(page, "내 전적").click();
    const profile = page.getByRole("dialog", { name: "내 전적", exact: true });
    await expect(profile.locator(".rankGameBadge")).toBeInViewport({
      ratio: 1,
    });
    await expect(profile.locator(".accountProfileEditor")).not.toHaveAttribute(
      "open",
      "",
    );
    await expect(profile.locator(".accountIdentityName strong")).toHaveText(
      "design_review",
    );
    await expect(
      profile.getByRole("button", { name: "닉네임 변경", exact: true }),
    ).toBeHidden();
    await stable(page);
    const person = profile.locator(".accountIdentityPhoto .seatAvatarPerson");
    const centerError = await person.evaluate((icon) => {
      const face = icon.parentElement!.getBoundingClientRect(),
        mark = icon.getBoundingClientRect();
      return Math.abs((face.left + face.right - mark.left - mark.right) / 2);
    });
    expect(centerError).toBeLessThan(1);
    await page.screenshot({
      path: info.outputPath(`profile-${size.width}.png`),
    });
    // Native disclosure works with keyboard; editing is never removed.
    const summary = profile.locator(".accountProfileEditor > summary");
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(person).toHaveCSS("transform", "none");
    await expect(
      profile.getByRole("button", { name: "닉네임 변경", exact: true }),
    ).toBeVisible();
    await expect(
      profile.getByRole("button", { name: "사진 추가", exact: true }),
    ).toBeVisible();
    await summary.focus();
    await page.keyboard.press("Enter");
    await button(page, "계정 창 닫기").focus();
    await page.keyboard.press("Shift+Tab");
    expect(
      await page.evaluate(() => !!document.activeElement?.closest("dialog")),
    ).toBe(true);
    await page.keyboard.press("Escape");
    await button(page, "친구").click();
    await expect(
      page.getByRole("dialog", { name: "친구", exact: false }),
    ).toBeVisible();
    await expect(page.getByLabel("친구 아이디")).toBeInViewport();
    await page.screenshot({
      path: info.outputPath(`friends-${size.width}.png`),
    });
    await page.keyboard.press("Escape");
  }
  await button(page, "오목 2인").click();
  await page.screenshot({ path: info.outputPath("entry.png") });
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "방 만들기", exact: true })
    .click();
  await expect(page.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
  for (const size of desktops) {
    await page.setViewportSize(size);
    await page.mouse.move(1, 1);
    await expect(page.locator(".waitingControls")).toBeInViewport({ ratio: 1 });
    const clock = page.getByRole("combobox", { name: "오목 제한 시간" });
    await expect(clock).toBeVisible();
    const measures = await page
      .locator(".waitingTableScene")
      .evaluate((scene) => {
        const at = (selector: string) =>
          scene.querySelector(selector)!.getBoundingClientRect();
        const name = scene.querySelector<HTMLElement>(
          '.waitingSeat[data-own="true"] .waitingRankNameRow strong',
        )!;
        return {
          clockWidth: at(".tableSelect").width,
          controlsHeight: at(".waitingControls").height,
          nameFits: name.scrollWidth <= name.clientWidth,
          overflow: document.documentElement.scrollWidth > innerWidth,
        };
      });
    expect(measures.clockWidth).toBeLessThan(250);
    expect(measures.controlsHeight).toBeLessThan(80);
    expect(measures.nameFits).toBe(true);
    expect(measures.overflow).toBe(false);
    await stable(page);
    await page.screenshot({
      path: info.outputPath(`waiting-${size.width}.png`),
    });
    await clock.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("listbox")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(clock).toBeFocused();
  }
  expect(errors).toEqual([]);
});

test("all 16 rulebooks retain readable chapters and return keyboard focus", async ({
  page,
  club,
}, info) => {
  await page.setViewportSize(desktops[0]);
  await page.goto(club.url);
  for (const game of ids) {
    const trigger = button(page, catalog[game].name + " 게임 방법");
    await trigger.click();
    const rule = page.getByRole("dialog", {
      name: catalog[game].name,
      exact: true,
    });
    await expect(
      rule.getByRole("button", { name: "게임 방법 닫기" }),
    ).toBeFocused();
    await expect(rule.getByText("이렇게 이겨요")).toBeVisible();
    const body = rule.getByRole("article", { name: "게임 규칙 본문" });
    const metrics = await body.evaluate((element) => ({
      width: element.clientWidth,
      content: element.scrollWidth,
      font: parseFloat(getComputedStyle(element).fontSize),
    }));
    expect(metrics.content).toBeLessThanOrEqual(metrics.width + 1);
    expect(metrics.font).toBeGreaterThanOrEqual(14);
    if (["one", "journey", "world-trip"].includes(game))
      await page.screenshot({
        path: info.outputPath(`rules-${game}-1280.png`),
      });
    await body.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    await expect(
      rule.getByRole("button", { name: "게임 방법 닫기" }),
    ).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  }
});
