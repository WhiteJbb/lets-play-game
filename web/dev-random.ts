// crypto.randomUUID only exists in secure contexts; the debug preview is also
// opened over plain-HTTP Tailscale/LAN addresses, so provide it from getRandomValues.
if (typeof globalThis.crypto.randomUUID !== "function")
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    configurable: true,
    value: () => {
      const b = crypto.getRandomValues(new Uint8Array(16));
      b[6] = (b[6] & 0x0f) | 0x40;
      b[8] = (b[8] & 0x3f) | 0x80;
      const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
    },
  });

// Supply the game engine's narrow randomInt API in the dev browser only.
export function randomInt(first: number, second?: number) {
  const min = second === undefined ? 0 : first;
  const span = (second ?? first) - min;
  const capacity = 2 ** 32;
  if (
    !Number.isSafeInteger(min) ||
    !Number.isSafeInteger(span) ||
    span < 1 ||
    span > capacity
  )
    throw new RangeError("Invalid random range");
  const limit = capacity - (capacity % span);
  const sample = new Uint32Array(1);
  do crypto.getRandomValues(sample);
  while (sample[0] >= limit);
  return min + (sample[0] % span);
}
