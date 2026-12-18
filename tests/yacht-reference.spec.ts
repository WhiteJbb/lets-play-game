import { memberName } from "./fixtures/nickname.ts";
import { test, expect } from "@playwright/test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { createApp } from "../server/app.ts";
import { start } from "../server/engine.ts";
import { Yacht } from "../server/dice.ts";

test("Yacht live placement awards the 63-point bonus in the score sheet and on both devices", async ({
  browser,
  page: host,
}, info) => {
  const code = randomBytes(32).toString("base64url");
  const launch = start.yacht;
  start.yacht = (names) => {
    const g = new Yacht(names);
    g.sheet[0].splice(0, 5, 3, 6, 9, 12, 15);
    g.dice = [6, 6, 6, 3, 2];
    g.rolls = 1;
    return g;
  };
  const guest = await browser.newPage({
    viewport: { width: 320, height: 735 },
    hasTouch: true,
    isMobile: true,
  });
  const { app, server, stop } = createApp({
    dbPath: ":memory:",
    signupInviteCode: code,
  });
  app.use(express.static("dist"));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const address = server.address();
    if (!address || typeof address !== "object") throw Error("fixture server");
    const url = "http://127.0.0.1:" + address.port;
    expect(
      (
        await host.request.post(url + "/api/register", {
          headers: { Origin: url },
          data: {
            username: "yacht_reference",
            password: "score fixture password",
            inviteCode: code,
          },
        })
      ).status(),
    ).toBe(201);
    await host.goto(url);
    await host
      .getByRole("button", { name: "요트 다이스 2–6인", exact: true })
      .click();
    const details = host.getByRole("dialog", { name: "요트 다이스" });
    await memberName(host, "민트");
    await details
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await expect(host.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
    await guest.goto(host.url());
    await guest.getByLabel("닉네임").fill("망고");
    await guest.getByRole("button", { name: "입장하기", exact: true }).tap();
    await host.getByRole("button", { name: "게임 시작", exact: true }).click();
    const sheet = host.locator(".sheet"),
      points = (label: string | RegExp) =>
        sheet.getByRole("row", { name: label }).locator("td").first();
    const ratios = await sheet.evaluate((book) => {
      const extract = (value: string) =>
        value.match(/[\d.]+/g)?.map(Number) ?? [];
      const linear = (v: number) =>
        (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      const luma = (c: number[]) =>
        0.2126 * linear(c[0]) + 0.7152 * linear(c[1]) + 0.0722 * linear(c[2]);
      const selectors = {
        subtotal: ".scoreSummary th",
        "bonus caption": ".scoreBonus th small",
        "bonus progress": ".scoreProgress",
        total: ".scoreTotal td",
        recorded: ".scoreCommitted",
        empty: ".scoreEmpty",
        candidate: '[data-score-state="candidate"] button:not([data-zero])',
        "zero candidate": "[data-zero]",
      };
      return Object.fromEntries(
        Object.entries(selectors).map(([label, selector]) => {
          const targets = Array.from(
            book.querySelectorAll<HTMLElement>(selector),
          );
          if (!targets.length) return [label, 0];
          const ratios = targets.map((target) => {
            const fg = luma(extract(getComputedStyle(target).color));
            let bg = -1;
            for (let n: HTMLElement | null = target; n; n = n.parentElement) {
              const color = extract(getComputedStyle(n).backgroundColor);
              if (color.length >= 3 && (color[3] ?? 1) > 0.98) {
                bg = luma(color);
                break;
              }
            }
            return bg < 0
              ? 0
              : (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
          });
          return [label, Math.min(...ratios)];
        }),
      );
    });
    console.log("Yacht live scorebook contrast:", JSON.stringify(ratios));
    for (const [label, ratio] of Object.entries(ratios))
      expect(ratio, label + " contrast").toBeGreaterThanOrEqual(4.5);
    const zero = sheet.locator('button[data-zero="true"]').first();
    const pending = zero.locator("xpath=ancestor::td");
    await expect(pending).toHaveAttribute("data-score-state", "candidate");
    await expect(
      host.locator('.sheet td:not([data-you="true"]) button'),
    ).toHaveCount(0);
    await zero.focus();
    await expect(zero).toBeFocused();
    expect(
      await zero.evaluate((n) => parseFloat(getComputedStyle(n).outlineWidth)),
    ).toBeGreaterThanOrEqual(2);
    host.once("dialog", (dialog) => void dialog.dismiss());
    await zero.press("Enter");
    await expect(pending).toHaveAttribute("data-score-state", "candidate");
    await expect(points(/^상단 소계/)).toHaveText("45");
    await expect(points(/^상단 보너스/)).toHaveText("45/63");
    await expect(host.locator(".sheet tfoot button")).toHaveCount(0);
    await expect(sheet.locator("[data-score-row] th")).toHaveCount(12);
    await host
      .getByRole("button", { name: "6의 합 18점", exact: true })
      .click();
    await expect(points(/^상단 소계/)).toHaveText("63");
    await expect(points(/^상단 보너스/)).toHaveText("+35");
    await expect(points(/^합계/)).toHaveText("98점");
    await expect(guest.locator(".sheet [data-bonus=true]")).toHaveText("+35");
    await expect(guest.locator(".seatTop")).toContainText("98점");
    expect(
      await guest.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await guest
      .getByRole("button", { name: "주사위 굴리기", exact: true })
      .tap();
    const mobileJump = guest.getByRole("button", {
      name: "점수 기록",
      exact: true,
    });
    await mobileJump.tap();
    await expect(guest.locator(".sheetHead")).toBeFocused();
    const totalRow = guest.locator(".sheet .scoreTotal");
    await totalRow.evaluate((n) => n.scrollIntoView({ block: "center" }));
    await expect
      .poll(() =>
        totalRow.evaluate((n) => {
          const rect = n.getBoundingClientRect();
          return !!document
            .elementFromPoint(rect.left + 12, rect.top + rect.height / 2)
            ?.closest(".scoreTotal");
        }),
      )
      .toBe(true);
    const mobileZero = guest.locator('.sheet button[data-zero="true"]').last();
    const zeroRow = mobileZero.locator("xpath=ancestor::tr");
    const label = await zeroRow.locator("th").innerText();
    guest.once("dialog", (dialog) => void dialog.accept());
    await mobileZero.tap();
    const saved = guest
      .locator(".sheet")
      .locator("[data-score-row]")
      .filter({ has: guest.getByRole("rowheader", { name: label, exact: true }) })
      .locator('td[data-you="true"]');
    await expect(saved).toHaveAttribute("data-score-state", "recorded");
    await expect(saved).toContainText("0");
    await expect(
      host
        .locator(".sheet")
        .locator("[data-score-row]")
        .filter({ has: host.getByRole("rowheader", { name: label, exact: true }) })
        .locator("td")
        .last(),
    ).toHaveAttribute("data-score-state", "recorded");
    await guest
      .locator(".sheet")
      .screenshot({ path: info.outputPath("yacht-upper-bonus-320.png") });
  } finally {
    start.yacht = launch;
    await guest.close();
    await stop();
  }
});
