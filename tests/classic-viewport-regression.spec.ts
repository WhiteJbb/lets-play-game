import { expect, test, type Page } from "@playwright/test";
import { chooseOption } from "./table-select-driver.ts";
import { memberName } from "./fixtures/nickname.ts";

const sizes = [
  [1152, 768],
  [1280, 720],
  [1440, 900],
  [1744, 1350],
  [1920, 1080],
  [2560, 1080],
] as const;
const boards = {
  janggi: ".woodRim",
  chess: ".woodRim",
  gomoku: ".woodGrid",
  domino: ".dominoScene",
  yut: ".yutBoard",
};
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
async function start(p: Page, game: string) {
  await p.goto("http://127.0.0.1:4318/debug");
  await p.getByRole("checkbox", { name: "다른 좌석 자동 진행" }).uncheck();
  await chooseOption(p.getByRole("combobox", { name: "미리볼 게임" }), game);
  await button(p, "게임 시작").click();
  await expect(p.locator(".play")).toHaveAttribute("data-game", game);
  await p.locator(boards[game as keyof typeof boards]).waitFor();
  await p.evaluate(() => document.fonts.ready);
}
async function geometry(p: Page, selector: string) {
  return p.locator(".roomStage").evaluate((stage, selector) => {
    const rect = (el: Element) => {
      const b = el.getBoundingClientRect();
      return {
        x: b.x,
        y: b.y,
        w: b.width,
        h: b.height,
        right: b.right,
        bottom: b.bottom,
      };
    };
    const visible = (el: Element) =>
      el.getBoundingClientRect().width > 0 &&
      el.getBoundingClientRect().height > 0;
    const inside = (
      a: ReturnType<typeof rect>,
      b: ReturnType<typeof rect>,
      tolerance = 1,
    ) =>
      a.x >= b.x - tolerance &&
      a.y >= b.y - tolerance &&
      a.right <= b.right + tolerance &&
      a.bottom <= b.bottom + tolerance;
    const viewport = {
      x: 0,
      y: 0,
      w: innerWidth,
      h: innerHeight,
      right: innerWidth,
      bottom: innerHeight,
    };
    const board = rect(stage.querySelector(selector)!);
    const header = rect(stage.querySelector(".roomTitle")!);
    const targets = [
      ...stage.querySelectorAll(
        ".dock button:enabled, .boneRail button:enabled, [aria-label='윷 던지기']",
      ),
    ].filter(visible);
    const badActions = targets
      .filter(
        (el) => !inside(rect(el), viewport) || rect(el).y < header.bottom - 1,
      )
      .map((el) => ({ text: el.textContent, box: rect(el) }));
    const glyphs = [...stage.querySelectorAll(".duelGrid .man b")].map((el) => {
      const token = rect(el.parentElement!);
      const range = document.createRange();
      range.selectNodeContents(el);
      const text = rect({
        getBoundingClientRect: () => range.getBoundingClientRect(),
      } as Element);
      return {
        text: el.textContent,
        token,
        glyph: text,
        contained: inside(text, token, 1),
        readable: text.w >= token.w * 0.4,
      };
    });
    const pass = stage.querySelector(".dock button[data-action='pass']");
    const passProblems: string[] = [];
    if (pass) {
      const b = rect(pass);
      const range = document.createRange();
      range.selectNodeContents(pass);
      if (range.getClientRects().length !== 1) passProblems.push("label wraps");
      for (const el of [
        ...stage.querySelectorAll(
          ".fieldTop, .tableSeats, .duelTaken, .duelNotation, .selfSeat",
        ),
      ].filter(visible)) {
        const r = rect(el);
        if (
          Math.min(b.right, r.right) - Math.max(b.x, r.x) > 1 &&
          Math.min(b.bottom, r.bottom) - Math.max(b.y, r.y) > 1
        )
          passProblems.push("overlap " + el.className);
      }
      const hit = document.elementFromPoint(b.x + b.w / 2, b.y + b.h / 2);
      if (!hit || !pass.contains(hit)) passProblems.push("center not hittable");
    }
    return {
      board,
      header,
      fits: inside(board, viewport),
      boardBelowHeader: board.y >= header.bottom - 1,
      overflow: stage.scrollWidth - stage.clientWidth,
      badActions,
      passProblems,
      glyphs,
    };
  }, selector);
}
for (const [game, selector] of Object.entries(boards)) {
  test(`${game}: PC normal/native geometry, glyph ink and active actions`, async ({
    browser,
  }, info) => {
    test.setTimeout(180000);
    const p = await browser.newPage({ reducedMotion: "reduce" });
    const rows = [];
    try {
      await start(p, game);
      for (const [width, height] of sizes) {
        await p.setViewportSize({ width, height });
        for (const mode of ["normal", "native"]) {
          if (mode === "native") {
            await button(p, "전체 화면").click();
            await expect(p.locator(".roomStage")).toHaveAttribute(
              "data-fullscreen",
              "native",
            );
            expect(await p.evaluate(() => !!document.fullscreenElement)).toBe(
              true,
            );
          } else {
            await expect(p.locator(".roomStage")).toHaveAttribute(
              "data-fullscreen",
              "normal",
            );
            await p
              .locator(".roomStage")
              .evaluate((el) => el.scrollIntoView({ block: "start" }));
          }
          await p.evaluate(
            () =>
              new Promise<void>((r) =>
                requestAnimationFrame(() => requestAnimationFrame(() => r())),
              ),
          );
          const row = await geometry(p, selector);
          rows.push({ width, height, mode, ...row });
          expect
            .soft(row.fits, `${width}x${height} ${mode} board fits`)
            .toBe(true);
          expect
            .soft(row.boardBelowHeader, `${width} ${mode} header`)
            .toBe(true);
          expect.soft(row.overflow).toBeLessThanOrEqual(1);
          expect.soft(row.badActions, `${width} ${mode} actions`).toEqual([]);
          expect.soft(row.passProblems, `${width} ${mode} pass`).toEqual([]);
          expect
            .soft(
              row.glyphs.filter((g) => !g.contained || !g.readable),
              `${width} ${mode} glyph containment`,
            )
            .toEqual([]);
          if (
            (game === "janggi" && [1440, 1744, 2560].includes(width)) ||
            width === 1280
          )
            await p.screenshot({
              path: info.outputPath(`${game}-${width}-${mode}.png`),
            });
          if (mode === "native") {
            await button(p, "전체 화면 종료").click();
            await expect(p.locator(".roomStage")).toHaveAttribute(
              "data-fullscreen",
              "normal",
            );
            await expect
              .poll(() => p.evaluate(() => document.fullscreenElement === null))
              .toBe(true);
          }
        }
      }
    } finally {
      await info.attach("measurements", {
        body: JSON.stringify(rows, null, 2),
        contentType: "application/json",
      });
      await p.close();
    }
  });
}
test("Janggi focus fallback preserves token lettering and pass action", async ({
  browser,
}) => {
  const p = await browser.newPage({ viewport: { width: 1152, height: 768 } });
  await p.addInitScript(() =>
    Object.defineProperty(Element.prototype, "requestFullscreen", {
      configurable: true,
      value: undefined,
    }),
  );
  try {
    await start(p, "janggi");
    await button(p, "전체 화면").click();
    await expect(p.locator(".roomStage")).toHaveAttribute(
      "data-fullscreen",
      "focus",
    );
    const row = await geometry(p, ".woodRim");
    expect(row.fits).toBe(true);
    expect(row.passProblems).toEqual([]);
    expect(row.glyphs.filter((g) => !g.contained || !g.readable)).toEqual([]);
    await p.locator('[data-square="a4"]').click();
    await p.locator('[data-square="a5"]').click();
    await expect(p.locator('[data-square="a5"] .man')).toHaveCount(1);
  } finally {
    await p.close();
  }
});
test("two real Janggi clients synchronize a legal move and consecutive passes across normal/fullscreen", async ({
  browser,
}, info) => {
  const a = await browser.newPage({ viewport: { width: 1440, height: 900 } }),
    b = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const origin = "http://127.0.0.1:4317";
  try {
    expect(
      (
        await a.request.post(origin + "/api/register", {
          headers: { Origin: origin },
          data: {
            username: "janggi_viewport_host",
            password: "test janggi viewport passphrase",
            inviteCode: process.env.HANPAN_TEST_INVITE,
          },
        })
      ).status(),
    ).toBe(201);
    await a.goto(origin);
    await button(a, "장기 2인").click();
    await memberName(a, "참새");
    await a
      .getByRole("dialog")
      .getByRole("button", { name: "방 만들기", exact: true })
      .click();
    await expect(a.locator(".copy b")).toHaveText(/^[A-Z2-9]{6}$/);
    await b.goto(a.url());
    await b.getByLabel("닉네임", { exact: true }).fill("망고");
    await button(b, "입장하기").click();
    await button(a, "게임 시작").click();
    await a.locator('[data-square="a4"]').click();
    await a.locator('[data-square="a5"]').click();
    await expect(b.locator('[data-square="a5"] .man')).toHaveCount(1);
    await button(b, "전체 화면").click();
    await button(b, "한 수 쉼").click();
    await expect(button(a, "한 수 쉼 · 무승부")).toBeEnabled();
    const normal = await geometry(a, ".woodRim");
    expect(normal.passProblems).toEqual([]);
    await a.screenshot({
      path: info.outputPath("live-janggi-after-opponent-pass.png"),
    });
    await button(a, "한 수 쉼 · 무승부").click();
    await expect(a.locator(".winner")).toContainText("무승부");
    await expect(b.locator(".winner")).toContainText("무승부");
  } finally {
    await a.close();
    await b.close();
  }
});
