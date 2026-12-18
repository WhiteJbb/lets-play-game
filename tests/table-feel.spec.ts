import { chooseOption } from "./table-select-driver.ts";
import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";

const solo = "http://127.0.0.1:4318/debug";
const btn = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });

test("52 standard card faces, accessible indices and private backs on mobile", async ({
  browser,
}, info) => {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  try {
    await page.goto(solo);
    await page.getByText("테스트용 카드 52장 보기").click();
    const deck = page.locator(".cardCatalogue .card");
    await expect(deck).toHaveCount(52);
    await expect(page.locator(".cardCatalogue .card svg")).toHaveCount(0);
    await expect
      .poll(() =>
        page
          .locator(".cardCatalogue .cardCourtPrint img")
          .evaluateAll(
            (figures) =>
              figures.filter(
                (image) => (image as HTMLImageElement).naturalWidth > 0,
              ).length,
          ),
      )
      .toBe(24);
    const programs = await deck.evaluateAll((cards) =>
      cards.map((card) => ({
        rank: card.getAttribute("data-rank"),
        suit: card.getAttribute("data-suit"),
        count: card.querySelectorAll("[data-pip]").length,
        court: card.querySelector("[data-court]")?.getAttribute("data-court"),
        cornerRanks: [...card.querySelectorAll("[data-card-index]")].map(
          (e) => e.textContent,
        ),
      })),
    );
    expect(
      new Set(programs.map((c) => (c.rank ?? "") + (c.suit ?? ""))).size,
    ).toBe(52);
    for (const c of programs) {
      expect(c.cornerRanks).toEqual([c.rank, c.rank]);
      if (c.rank && "JQK".includes(c.rank)) expect(c.court).toEqual(c.rank);
      else expect(c.count).toEqual(c.rank === "A" ? 1 : Number(c.rank));
    }
    const hearts = page.locator(
      ".cardCatalogue [data-rank='7'][data-suit='♥'] [data-pip]",
    );
    await expect(hearts).toHaveCount(7);
    expect(
      await hearts.first().evaluate((node) => getComputedStyle(node).maskImage),
    ).toContain("pip-heart");
    await expect(
      page.locator(
        ".cardCatalogue [data-rank='Q'][data-suit='♠'] [data-court='Q']",
      ),
    ).toHaveCount(1);
    await page
      .locator(".cardCatalogue")
      .screenshot({ path: info.outputPath("cards.png") });
    await page.getByText("테스트용 카드 52장 보기").click();
    await chooseOption(page.getByLabel("미리볼 게임"), "one");
    await btn(page, "게임 시작").click();
    await expect(page.locator(".tableSeat [aria-label='뒷면']")).toHaveCount(7);
    await expect(
      page.locator(".tableSeat [data-rank], .tableSeat [data-suit]"),
    ).toHaveCount(0);
    await expect(page.locator(".hand [data-rank]")).toHaveCount(7);
    await page.screenshot({
      path: info.outputPath("mobile-one-card.png"),
      fullPage: true,
    });
  } finally {
    await page.close();
  }
});

test("table feedback sounds only on opt-in, rolls animate, reduced motion and persisted mute", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const audioLoads: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("table-foley.mp3")) audioLoads.push(req.url());
  });
  await page.addInitScript(() => {
    const tally = { tracks: 0 };
    (
      window as Window & { tableSoundTest?: { tracks: number } }
    ).tableSoundTest = tally;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      tally.tracks++;
      return start.apply(this, args);
    };
  });
  const tracks = () =>
    page.evaluate(
      () =>
        (window as Window & { tableSoundTest?: { tracks: number } })
          .tableSoundTest!.tracks,
    );
  await page.goto(solo);
  await btn(page, "게임 시작").click();
  expect(await tracks()).toBe(0);
  expect(audioLoads).toEqual([]);
  const downloaded = page.waitForResponse((r) =>
    r.url().includes("table-foley.mp3"),
  );
  await btn(page, "효과음 켜기").click();
  await downloaded;
  await expect(btn(page, "효과음 끄기")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await btn(page, "주사위 굴리기").click();
  await expect(page.locator(".felt")).toHaveAttribute("data-cue", "roll");
  await expect.poll(tracks).toBeGreaterThan(0);
  await expect(page.locator(".dice [data-result-face]")).toHaveCount(5);
  await page.screenshot({ path: info.outputPath("desktop-yacht.png") });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(page.locator(".diceCourt canvas")).toHaveCount(0);
  await expect(page.locator(".dice .flatDie").first()).toBeVisible();
  await btn(page, "효과음 끄기").click();
  const heard = await tracks();
  await btn(page, "다시 굴리기").click();
  expect(await tracks()).toBe(heard);
  await page.reload();
  await expect(btn(page, "효과음 켜기")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  expect(await tracks()).toBe(0);
});

test("lobby first paint defers room, account dialog and effects; hashed asset cache is immutable", async ({
  page,
  request,
}, info) => {
  const assets: string[] = [];
  page.on("request", (req) => {
    if (req.url().includes("/assets/")) assets.push(req.url());
  });
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /TABLE No\. 5/i }),
  ).toBeVisible();
  await expect(page.getByText("연결됨")).toBeVisible();
  expect(
    assets.every(
      (url) => !/\/(?:room|account|sound|dice-court-webgl|three)-/.test(url),
    ),
  ).toBe(true);
  expect(assets.some((url) => /\/esm-/.test(url))).toBe(true);
  const asset = await request.get(
    assets.find((url) => /\/index-.*\.js/.test(url))!,
  );
  expect(asset.headers()["cache-control"]).toMatch(
    /max-age=31536000.*immutable/,
  );
  await page.screenshot({ path: info.outputPath("lobby.png"), fullPage: true });
  const artwork = assets.filter((url) => /room05-/.test(url));
  expect(artwork).toHaveLength(1);
  expect(artwork[0]).toContain("1120");
  await btn(page, "로그인").click();
  await expect(
    page.getByRole("heading", { name: "TABLE NO. 5 계정" }),
  ).toBeVisible();
  expect(assets.some((url) => /\/account-/.test(url))).toBe(true);
});

test("title screen uses only one compact mobile image and remains readable at narrow sizes", async ({
  browser,
}, info) => {
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const arts: string[] = [];
  phone.on("request", (req) => {
    if (req.url().includes("room05-")) arts.push(req.url());
  });
  try {
    await phone.goto("/");
    await expect(
      phone.getByRole("heading", { name: /TABLE No\. 5/i }),
    ).toBeVisible();
    const loaded = await phone
      .locator(".clubPhoto img")
      .evaluate((image) =>
        (image as HTMLImageElement)
          .decode()
          .then(() => (image as HTMLImageElement).naturalWidth),
      );
    expect(loaded).toBe(640);
    expect(arts).toHaveLength(1);
    expect(arts[0]).toContain("640");
    for (const width of [320, 390, 700, 768]) {
      await phone.setViewportSize({ width, height: 844 });
      expect(
        await phone.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
    await phone.setViewportSize({ width: 390, height: 844 });
    await phone.screenshot({ path: info.outputPath("mobile-lobby.png") });
  } finally {
    await phone.close();
  }
});
