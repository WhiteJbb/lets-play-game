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
    const programs = await deck.evaluateAll((cards) =>
      cards.map((card) => ({
        rank: card.getAttribute("data-rank"),
        suit: card.getAttribute("data-suit"),
        count: card.querySelectorAll("[data-pip]").length,
        court: card.querySelector("[data-court]")?.getAttribute("data-court"),
        cornerRanks: [...card.querySelectorAll("text")].map(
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
    await expect(
      page.locator(".cardCatalogue [data-rank='7'][data-suit='♥'] [data-pip]"),
    ).toHaveCount(7);
    await expect(
      page.locator(
        ".cardCatalogue [data-rank='Q'][data-suit='♠'] [data-court='Q']",
      ),
    ).toHaveCount(1);
    await page
      .locator(".cardCatalogue")
      .screenshot({ path: info.outputPath("cards.png") });
    await page.getByText("테스트용 카드 52장 보기").click();
    await page.getByLabel("미리볼 게임").selectOption("one");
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
  await page.addInitScript(() => {
    const tally = { tracks: 0 };
    (
      window as Window & { tableSoundTest?: { tracks: number } }
    ).tableSoundTest = tally;
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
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
  const downloaded = page.waitForResponse((r) =>
    r.url().includes("/web/sound.ts"),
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
  expect(
    await page
      .locator(".dice .die")
      .first()
      .evaluate((el) => getComputedStyle(el).animationName),
  ).toBe("tumble");
  await page.screenshot({ path: info.outputPath("desktop-yacht.png") });
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(
    await page
      .locator(".dice .die")
      .first()
      .evaluate((el) => getComputedStyle(el).animationName),
  ).toBe("none");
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
    page.getByRole("heading", { name: /오늘 밤, 같이/ }),
  ).toBeVisible();
  await expect(page.getByText("서버 연결됨")).toBeVisible();
  expect(assets.every((url) => !/\/(?:room|account|sound)-/.test(url))).toBe(
    true,
  );
  expect(assets.some((url) => /\/esm-/.test(url))).toBe(true);
  const asset = await request.get(
    assets.find((url) => /\/index-.*\.js/.test(url))!,
  );
  expect(asset.headers()["cache-control"]).toMatch(
    /max-age=31536000.*immutable/,
  );
  await page.screenshot({ path: info.outputPath("lobby.png"), fullPage: true });
  await btn(page, "로그인").click();
  await expect(
    page.getByRole("heading", { name: "TABLE NO. 5 계정" }),
  ).toBeVisible();
  expect(assets.some((url) => /\/account-/.test(url))).toBe(true);
});
