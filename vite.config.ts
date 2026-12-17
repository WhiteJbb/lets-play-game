import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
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
