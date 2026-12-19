import assert from "node:assert/strict";
import { once } from "node:events";
import {
  readFileSync,
  mkdtempSync,
  mkdirSync,
  copyFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, get, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import express from "express";
import sharp from "sharp";
import { serveGamePages, shareOrigin } from "../server/share-preview.ts";

async function fixture(trust?: string) {
  const app = express();
  if (trust) app.set("trust proxy", trust);
  const root = mkdtempSync(join(tmpdir(), "table-share-"));
  mkdirSync(join(root, "social"));
  copyFileSync("index.html", join(root, "index.html"));
  copyFileSync(
    "public/social/table-no-5-v1.jpg",
    join(root, "social/table-no-5-v1.jpg"),
  );
  app.use(serveGamePages(root));
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    close: () =>
      new Promise<void>((resolve) =>
        server.close(() => {
          rmSync(root, { recursive: true, force: true });
          resolve();
        }),
      ),
    request: (
      path: string,
      headers: Record<string, string> = {},
      method = "GET",
    ) =>
      new Promise<{
        status: number;
        body: Buffer;
        headers: IncomingHttpHeaders;
      }>((resolve, reject) => {
        get(
          {
            hostname: "127.0.0.1",
            port: (server.address() as AddressInfo).port,
            path,
            headers,
            method,
          },
          async (res) => {
            const chunks: Buffer[] = [];
            for await (const b of res) chunks.push(Buffer.from(b));
            resolve({
              status: res.statusCode!,
              body: Buffer.concat(chunks),
              headers: res.headers,
            });
          },
        ).on("error", reject);
      }),
  };
}

test("share metadata is initial HTML for lobby, invite and encoded index with no private values", async () => {
  const f = await fixture();
  try {
    let baseline = "";
    for (const path of [
      "/",
      "/?room=123456&token=PRIVATE_TEST",
      "/index.html",
      "/%69ndex.html",
      "/a/%2e%2e/index.html",
    ]) {
      const r = await f.request(path, { Host: "table.example:3001" });
      assert.equal(r.status, 200);
      assert.match(r.headers["content-type"]!, /text\/html/);
      assert.equal(r.headers["cache-control"], "no-store");
      const html = r.body.toString();
      assert.match(
        html,
        /property="og:image"\s+content="http:\/\/table.example:3001\/social\/table-no-5-v1.jpg"/,
      );
      assert.match(html, /name="twitter:card" content="summary_large_image"/);
      assert.match(html, /og:image:width" content="1200"/);
      assert.match(html, /og:image:height" content="630"/);
      assert.doesNotMatch(html, /123456|PRIVATE_TEST|__TABLE_PUBLIC_ORIGIN__/);
      if (baseline) assert.equal(html, baseline);
      baseline = html;
    }
    const head = await f.request("/", { Host: "table.example" }, "HEAD");
    assert.equal(head.status, 200);
    assert.equal(head.body.length, 0);
    assert.equal(head.headers["cache-control"], "no-store");
    for (const path of [
      "/debug",
      "/api/unknown",
      "/admin",
      "/.env",
      "/social/../.env",
      "/%ZZ",
    ]) {
      assert.ok((await f.request(path)).status >= 400, path);
    }
  } finally {
    await f.close();
  }
});

test("only configured proxy determines protocol; forwarded host never changes origin", async () => {
  for (const [trust, expected] of [
    [undefined, "http"],
    ["loopback", "https"],
    ["192.0.2.1", "http"],
  ] as const) {
    const f = await fixture(trust);
    try {
      const r = await f.request("/", {
        Host: "table.example",
        "X-Forwarded-Proto": "https",
        "X-Forwarded-Host": "untrusted.example",
      });
      assert.equal(r.status, 200);
      assert.match(
        r.body.toString(),
        new RegExp(`content="${expected}://table.example/"`),
      );
      assert.doesNotMatch(r.body.toString(), /untrusted.example/);
    } finally {
      await f.close();
    }
  }
});

test("invalid host and protocol cannot inject metadata or redirect a request", async () => {
  const f = await fixture("loopback");
  try {
    for (const host of [
      'evil.example"><script>x</script>',
      "a@evil.example",
      "example.com/path",
      "example.com?secret=1",
      "a,b",
      "[invalid]",
      "a:99999",
      "a".repeat(256),
    ]) {
      const r = await f.request("/", { Host: host });
      assert.equal(r.status, 400, host);
      assert.doesNotMatch(r.body.toString(), /<script>/);
    }
    assert.equal(
      (
        await f.request("/", {
          Host: "table.example",
          "X-Forwarded-Proto": "javascript",
        })
      ).status,
      400,
    );
    for (const host of [
      "localhost:3000",
      "[::1]:3000",
      "xn--o39a.example",
      "table.example",
    ]) {
      const r = await f.request("/", { Host: host });
      assert.equal(r.status, 200, host);
    }
    assert.equal(
      shareOrigin({ get: () => undefined, protocol: "http" } as never),
      undefined,
    );
  } finally {
    await f.close();
  }
});

test("public versioned JPEG is valid 1200x630 and cacheable without auth", async () => {
  const f = await fixture();
  try {
    const r = await f.request("/social/table-no-5-v1.jpg");
    assert.equal(r.status, 200);
    assert.equal(r.headers["content-type"], "image/jpeg");
    assert.match(r.headers["cache-control"]!, /max-age=31536000, immutable/);
    assert.equal(r.headers["set-cookie"], undefined);
    const meta = await sharp(r.body).metadata();
    assert.equal(meta.width, 1200);
    assert.equal(meta.height, 630);
    assert.equal(meta.format, "jpeg");
    assert.ok(r.body.length < 300_000);
    assert.deepEqual(r.body, readFileSync("public/social/table-no-5-v1.jpg"));
    assert.equal(
      (
        await f.request("/social/table-no-5-v1.jpg", {
          "If-None-Match": r.headers.etag!,
        })
      ).status,
      304,
    );
  } finally {
    await f.close();
  }
});

test("preview click URL preserves only one valid room code and no extra query", async () => {
  const f = await fixture();
  try {
    for (const [query, expected] of [
      ["?room=ABCD23&token=SECRET", "?room=ABCD23"],
      ["?room=abcd23", "?room=ABCD23"],
      ["?room=ABCD23&room=ZZZZZZ", ""],
      ["?room=ABCD23%22", ""],
      ["?room=000000", ""],
      ["?token=SECRET&username=PRIVATE", ""],
    ]) {
      const r = await f.request("/" + query, { Host: "table.example" });
      const html = r.body.toString();
      assert.ok(
        html.includes(
          `property="og:url" content="http://table.example/${expected}"`,
        ),
      );
      assert.doesNotMatch(html, /SECRET|PRIVATE|__TABLE_PUBLIC_/);
      assert.match(
        html,
        /property="og:image"\s+content="http:\/\/table.example\/social\/table-no-5-v1.jpg"/,
      );
    }
  } finally {
    await f.close();
  }
});
