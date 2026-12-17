import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const br = promisify(brotliCompress);
const gz = promisify(gzip);

export default defineConfig({
  plugins: [
    {
      name: "precompress-game-bundles",
      apply: "build",
      async writeBundle({ dir }, bundle) {
        if (!dir) return;
        await Promise.all(
          Object.keys(bundle).map(async (name) => {
            // Game art, audio and fonts already have their own codecs.
            if (!/^assets\/.+\.(?:js|css)$/.test(name)) return;
            const path = join(dir, name);
            const raw = await readFile(path);
            if (raw.length < 1024) return;
            const [brotli, gzip] = await Promise.all([
              br(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 6 } }),
              gz(raw, { level: 6 }),
            ]);
            await Promise.all([
              brotli.length < raw.length && writeFile(path + ".br", brotli),
              gzip.length < raw.length && writeFile(path + ".gz", gzip),
            ]);
          }),
        );
      },
    },
    {
      name: "solo-preview-random",
      apply: "serve",
      enforce: "pre",
      resolveId(id, importer) {
        // The dev-only browser preview uses the exact same game classes. The
        // real game server still imports Node's crypto module as before.
        if (
          id === "node:crypto" &&
          importer?.split("?")[0].endsWith("/server/core.ts")
        )
          return fileURLToPath(new URL("./web/dev-random.ts", import.meta.url));
      },
    },
  ],
});
