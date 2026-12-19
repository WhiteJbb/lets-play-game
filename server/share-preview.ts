import { readFileSync } from "node:fs";
import { resolve, posix } from "node:path";
import express from "express";
import type { Request } from "express";

// The reverse proxy must preserve the original Host header, as it does for
// account origin checks. Never let X-Forwarded-Host supply a different authority.
export function shareOrigin(req: Request): string | undefined {
  const host = req.get("host");
  const protocol = req.protocol; // Express only honors XFP from TRUST_PROXY.
  if (!host || host.length > 255 || !/^[a-z0-9.:[\]-]+$/i.test(host)) return;
  if (protocol !== "http" && protocol !== "https") return;
  try {
    const url = new URL(`${protocol}://${host}`);
    if (
      !url.hostname ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search ||
      url.hash
    )
      return;
    return url.origin;
  } catch {
    return;
  }
}

const escapeAttribute = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c]!,
  );

export function renderSharePreview(
  html: string,
  req: Request,
): string | undefined {
  const origin = shareOrigin(req);
  if (!origin) return;
  // Preserve only the room code that the sender already shared, so a preview
  // click still joins that room. Never echo arbitrary query/token/account data.
  const params = new URL(req.originalUrl, origin).searchParams;
  const codes = params.getAll("room");
  const code = codes.length === 1 ? codes[0].toUpperCase() : "";
  const page =
    origin + "/" + (/^[A-HJ-NP-Z2-9]{6}$/.test(code) ? "?room=" + code : "");
  // No user-agent sniffing; crawlers and people receive identical metadata.
  return html
    .replaceAll("__TABLE_PUBLIC_ORIGIN__", escapeAttribute(origin))
    .replaceAll("__TABLE_PUBLIC_PAGE__", escapeAttribute(page));
}

export function serveGamePages(directory: string) {
  const root = resolve(directory);
  const html = readFileSync(resolve(root, "index.html"), "utf8");
  const router = express.Router();
  router.use((req, res, next) => {
    // Decode static-file aliases too; never expose the unrendered HTML template.
    let path: string;
    try {
      path = posix.normalize(decodeURIComponent(req.path));
    } catch {
      res.status(400).type("text").send("Invalid request path");
      return;
    }
    if (
      (req.method !== "GET" && req.method !== "HEAD") ||
      !["/", "/index.html", "/index.html/"].includes(path)
    ) {
      next();
      return;
    }
    res.set("Cache-Control", "no-store");
    const page = renderSharePreview(html, req);
    if (page === undefined) {
      res.status(400).type("text").send("Invalid request origin");
      return;
    }
    res.type("html").send(page);
  });
  // Versioned public brand art only. Private avatars keep their own auth/cache.
  router.use(
    "/social",
    express.static(resolve(root, "social"), {
      maxAge: "1y",
      immutable: true,
      index: false,
    }),
  );
  // No SPA wildcard: /debug, unknown APIs and private routes remain inaccessible.
  router.use(express.static(root, { index: false }));
  return router;
}
