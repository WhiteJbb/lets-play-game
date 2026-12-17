import { randomBytes } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export const avatarLimit = 2 * 1024 * 1024;
const edge = 256;
const maxEdge = 4096;
export const avatarToken = /^[A-Za-z0-9_-]{32}$/;
const url = (token: string) => "/api/avatars/" + token;

export const avatarSchema = `
  CREATE TABLE account_avatars (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    token TEXT NOT NULL UNIQUE CHECK(length(token) = 32),
    pixels BLOB NOT NULL CHECK(length(pixels) BETWEEN 1 AND 65536)
  ) STRICT;
`;

export function avatarStore(db: DatabaseSync) {
  const ref = db.prepare("SELECT token FROM account_avatars WHERE user_id=?");
  const get = db.prepare(
    "SELECT user_id AS owner, pixels FROM account_avatars WHERE token=?",
  );
  const remove = db.prepare("DELETE FROM account_avatars WHERE user_id=?");
  const replace = db.prepare(`
    INSERT INTO account_avatars(user_id,token,pixels) VALUES(?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET token=excluded.token, pixels=excluded.pixels
  `);
  return {
    ref: (id: number) => {
      const row = ref.get(id);
      return row ? url(row.token as string) : null;
    },
    get: (token: string) =>
      get.get(token) as { owner: number; pixels: Uint8Array } | undefined,
    replace(id: number, pixels: Buffer) {
      const token = randomBytes(24).toString("base64url");
      replace.run(id, token, pixels);
      return url(token);
    },
    remove: (id: number) => remove.run(id),
  };
}

export const avatarTypes = new Map([
  ["image/png", "png"],
  ["image/jpeg", "jpeg"],
  ["image/webp", "webp"],
]);

// Reject bytes following the real terminal marker rather than trusting MIME or
// accepting decoder tolerance for appended archives/documents.
function endsAtJpegEoi(data: Buffer) {
  if (data.length < 4 || data.readUInt16BE(0) !== 0xffd8) return false;
  let pos = 2,
    scan = false,
    sawScan = false;
  while (pos < data.length) {
    if (scan) {
      pos = data.indexOf(0xff, pos);
      if (pos === -1) return false;
    } else if (data[pos] !== 0xff) return false;
    while (data[pos] === 0xff) pos++;
    if (pos >= data.length) return false;
    const marker = data[pos++];
    if (scan && (marker === 0 || (marker >= 0xd0 && marker <= 0xd7))) continue;
    if (marker === 0xd9) return sawScan && pos === data.length;
    if (marker < 0xc0 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7))
      return false;
    if (pos + 2 > data.length) return false;
    const size = data.readUInt16BE(pos);
    if (size < 2 || pos + size > data.length) return false;
    pos += size;
    scan = marker === 0xda;
    sawScan ||= scan;
  }
  return false;
}

function framed(data: Buffer, kind: string) {
  if (data.length < 12 || data.length > avatarLimit) return false;
  if (kind === "jpeg") return endsAtJpegEoi(data);
  if (kind === "webp") {
    if (
      data.toString("ascii", 0, 4) !== "RIFF" ||
      data.toString("ascii", 8, 12) !== "WEBP" ||
      data.readUInt32LE(4) !== data.length - 8
    )
      return false;
    let pos = 12,
      image = false;
    while (pos + 8 <= data.length) {
      const type = data.toString("ascii", pos, pos + 4),
        len = data.readUInt32LE(pos + 4);
      if (
        !["VP8 ", "VP8L", "VP8X", "ALPH", "EXIF", "ICCP", "XMP "].includes(type)
      )
        return false;
      if (type === "VP8 " || type === "VP8L") {
        if (image) return false;
        image = true;
      }
      pos += 8 + len + (len & 1);
    }
    return image && pos === data.length;
  }
  if (
    kind !== "png" ||
    !data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  )
    return false;
  for (let pos = 8; pos + 12 <= data.length;) {
    const len = data.readUInt32BE(pos),
      type = data.toString("ascii", pos + 4, pos + 8);
    if (type === "acTL" || type === "fcTL" || type === "fdAT") return false;
    pos += 12 + len;
    if (type === "IEND") return len === 0 && pos === data.length;
  }
  return false;
}

export async function avatarPixels(data: Buffer, format: string) {
  if (!framed(data, format)) return;
  try {
    const { default: sharp } = await import("sharp");
    const image = sharp(data, {
      limitInputPixels: maxEdge * maxEdge,
      failOn: "warning",
      sequentialRead: true,
    });
    const info = await image.metadata();
    if (
      info.format !== format ||
      (info.pages ?? 1) !== 1 ||
      !info.width ||
      !info.height ||
      Math.max(info.width, info.height) > maxEdge
    )
      return;
    const pixels = await image
      .autoOrient()
      .resize(edge, edge, { fit: "cover" })
      .webp({ quality: 80 })
      .toBuffer();
    if (pixels.length <= 65536) return pixels;
  } catch {
    // Invalid, truncated, or excessive images are input errors, not server errors.
  }
}
