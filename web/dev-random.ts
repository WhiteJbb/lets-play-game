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
