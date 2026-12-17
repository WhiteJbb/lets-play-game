import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const dummySalt = randomBytes(16);
const dummyHash = Buffer.alloc(32);

export const defaultAdminName = "admin";
export const usernamePattern = /^[A-Za-z0-9_]{3,20}$/;
export const validPassword = (value: unknown): value is string =>
  typeof value === "string" &&
  [...value].length >= 12 &&
  Buffer.byteLength(value) <= 128 &&
  !/\p{Cs}/u.test(value);

function derive(password: string, salt: Buffer) {
  // Async scrypt using the OWASP 64 MiB configuration.
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      32,
      { N: 2 ** 16, r: 8, p: 2, maxmem: 80 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return "scrypt-v1:" + salt.toString("hex") + ":" + key.toString("hex");
}

export async function verifyPassword(
  password: string,
  stored: string | undefined,
) {
  const parts = stored?.match(/^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{64})$/);
  const key = await derive(
    password,
    parts ? Buffer.from(parts[1], "hex") : dummySalt,
  );
  const matches = timingSafeEqual(
    key,
    parts ? Buffer.from(parts[2], "hex") : dummyHash,
  );
  return !!parts && matches;
}
