import { readdirSync } from "node:fs";
import { resolve, sep } from "node:path";
import express from "express";

const cache = { maxAge: "1y", immutable: true };
const suffix = { br: ".br", gzip: ".gz" } as const;
type Encoding = keyof typeof suffix;

// Only the immutable Vite assets use precompression. Account, socket and
// avatar traffic never reach this handler and don't share its cache policy.
export function serveBuildAssets(directory: string) {
  const root = resolve(directory);
  let files: Set<string>;
  try {
    files = new Set(
      readdirSync(root, { recursive: true, encoding: "utf8" }).map((name) =>
        name.split(sep).join("/"),
      ),
    );
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    files = new Set(); // Starting without a build retains ordinary static behavior.
  }
  const router = express.Router();
  router.use((req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    let name: string;
    try {
      name = decodeURIComponent(req.path.slice(1));
    } catch {
      return next();
    }
    // Clients address a single canonical URL, never an encoded sidecar.
    if (/\.(?:js|css)\.(?:gz|br)$/.test(name)) return res.sendStatus(404);
    if (!/\.(?:js|css)$/.test(name) || !files.has(name)) return next();
    res.vary("Accept-Encoding");
    const sendBest = (): void => {
      const offered: Encoding[] = (["br", "gzip"] as const).filter((e) =>
        files.has(name + suffix[e]),
      );
      const selected = req.acceptsEncodings(...offered, "identity");
      if (!selected) {
        res.status(406).end();
        return;
      }
      if (selected === "identity") return next();
      // sendFile's validators and byte ranges describe this representation;
      // its media type still belongs to the original resource.
      const variant = name + suffix[selected as Encoding];
      res.sendFile(
        variant,
        {
          root,
          ...cache,
          headers: {
            "Content-Encoding": selected,
            "Content-Type": name.endsWith(".css")
              ? "text/css; charset=utf-8"
              : "text/javascript; charset=utf-8",
          },
        },
        (error: NodeJS.ErrnoException | undefined) => {
          if (
            !error ||
            error.code === "ECONNABORTED" ||
            error.syscall === "write"
          )
            return;
          if (error.code === "ENOENT" && !res.headersSent) {
            // A partial build may lose one representation. The URL keeps
            // working without disregarding a client's identity;q=0.
            files.delete(variant);
            return sendBest();
          }
          next(error);
        },
      );
    };
    sendBest();
  });
  router.use(express.static(root, cache));
  return router;
}
