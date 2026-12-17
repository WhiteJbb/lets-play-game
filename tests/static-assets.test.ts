import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { createServer, get, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import {
  brotliCompressSync,
  brotliDecompressSync,
  gzipSync,
  gunzipSync,
} from "node:zlib";
import express from "express";
import { serveBuildAssets } from "../server/static-assets.ts";

const js = Buffer.from("export const table = 'no5';\n".repeat(150));
const css = Buffer.from(":root{--table:#172}\n".repeat(150));
const image = Buffer.from("RIFFwebp-fixture");
const app = express();
const server = createServer(app);
let root: string;
let origin: string;
before(async () => {
  root = await mkdtemp(join(tmpdir(), "table-assets-"));
  const dir = join(root, "assets");
  await mkdir(dir);
  for (const [name, bytes] of [
    ["game-a.js", js],
    ["room-b.css", css],
  ] as const) {
    await writeFile(join(dir, name), bytes);
    await writeFile(join(dir, name + ".br"), brotliCompressSync(bytes));
    await writeFile(join(dir, name + ".gz"), gzipSync(bytes));
  }
  await writeFile(join(dir, "plain.js"), js);
  await writeFile(join(dir, "partial.js"), js);
  await writeFile(join(dir, "partial.js.br"), brotliCompressSync(js));
  await writeFile(join(dir, "table.webp"), image);
  await writeFile(join(root, "index.html"), "<main>game</main>");
  app.use("/assets", serveBuildAssets(dir));
  app.use(express.static(root));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
});
after(async () => {
  if (server.listening)
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  if (root) await rm(root, { recursive: true, force: true });
});

async function request(
  path: string,
  headers: Record<string, string> = {},
  method = "GET",
) {
  return new Promise<{
    code: number;
    headers: IncomingHttpHeaders;
    body: Buffer;
  }>((resolve, reject) => {
    const req = get(origin + path, { method, headers }, async (res) => {
      try {
        const chunks: Buffer[] = [];
        for await (const chunk of res) chunks.push(Buffer.from(chunk));
        resolve({
          code: res.statusCode!,
          headers: res.headers,
          body: Buffer.concat(chunks),
        });
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}

test("JS and CSS negotiate on a single immutable URL; decode exactly to identity", async () => {
  for (const [name, bytes, mime] of [
    ["game-a.js", js, "text/javascript"],
    ["room-b.css", css, "text/css"],
  ] as const) {
    const path = "/assets/" + name + "?v=1";
    const raw = await request(path);
    assert.equal(raw.code, 200);
    assert.deepEqual(raw.body, bytes);
    assert.equal(raw.headers["content-encoding"], undefined);
    assert.match(raw.headers.vary!, /Accept-Encoding/i);
    for (const [ae, encoding, decode] of [
      ["br, gzip;q=0.3", "br", brotliDecompressSync],
      ["br;q=0, gzip", "gzip", gunzipSync],
    ] as const) {
      const headers = { "Accept-Encoding": ae };
      const result = await request(path, headers);
      assert.equal(result.code, 200);
      assert.equal(result.headers["content-encoding"], encoding);
      assert.match(result.headers["content-type"]!, new RegExp(mime));
      assert.deepEqual(decode(result.body), bytes);
      assert.equal(
        Number(result.headers["content-length"]),
        result.body.length,
      );
      assert.match(result.headers.vary!, /Accept-Encoding/i);
      assert.match(
        result.headers["cache-control"]!,
        /max-age=31536000, immutable/,
      );
      assert.notEqual(result.headers.etag, raw.headers.etag);
      const hit = await request(path, {
        ...headers,
        "If-None-Match": result.headers.etag!,
      });
      assert.equal(hit.code, 304);
      assert.equal(
        (
          await request(path, {
            ...headers,
            "If-None-Match": raw.headers.etag!,
          })
        ).code,
        200,
      );
      const head = await request(path, headers, "HEAD");
      assert.equal(
        head.headers["content-length"],
        result.headers["content-length"],
      );
      assert.equal(head.body.length, 0);
      const range = await request(path, { ...headers, Range: "bytes=0-3" });
      assert.equal(range.code, 206);
      assert.deepEqual(range.body, result.body.subarray(0, 4));
    }
    assert.equal(
      (await request(path, { "Accept-Encoding": "br;q=0, gzip;q=0" })).headers[
        "content-encoding"
      ],
      undefined,
    );
    assert.equal(
      (await request(path, { "Accept-Encoding": "*;q=0" })).code,
      406,
    );
  }
});

test("fallbacks retain original behavior and errors never claim a content encoding", async () => {
  const headers = { "Accept-Encoding": "br,gzip" };
  for (const [path, expected] of [
    ["/assets/plain.js", js],
    ["/assets/table.webp", image],
  ] as const) {
    const res = await request(path, headers);
    assert.deepEqual(res.body, expected);
    assert.equal(res.headers["content-encoding"], undefined);
  }
  const index = await request("/", headers);
  assert.equal(index.code, 200);
  assert.doesNotMatch(index.headers["cache-control"]!, /immutable/);
  for (const path of [
    "/assets/missing.js",
    "/assets/game-a.js.br",
    "/missing",
  ]) {
    const res = await request(path, headers);
    assert.equal(res.code, 404);
    assert.equal(res.headers["content-encoding"], undefined);
  }
});

test("an unavailable sidecar falls back only if identity is acceptable", async () => {
  await rm(join(root, "assets", "partial.js.br"));
  const refused = await request("/assets/partial.js", {
    "Accept-Encoding": "br,identity;q=0",
  });
  assert.equal(refused.code, 406);
  assert.equal(refused.headers["content-encoding"], undefined);
  const raw = await request("/assets/partial.js", { "Accept-Encoding": "br" });
  assert.equal(raw.code, 200);
  assert.match(raw.headers.vary!, /Accept-Encoding/i);
  assert.deepEqual(raw.body, js);
});
