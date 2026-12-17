const between = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

export function getYutLaunch(
  dx: number,
  dy: number,
  width: number,
  height: number,
  elapsed: number,
) {
  const threshold = between(height * 0.17, 24, 56);
  if (-dy < threshold || Math.abs(dx) > -dy * 1.25) return undefined;
  const distance = Math.hypot(dx, dy);
  const speed = between(distance / Math.max(elapsed, 35), 0.23, 2);
  return {
    x: between((dx / Math.max(width, 1)) * 24, -15, 15),
    y: -(10 + 12 * speed),
    tilt: between((dx / distance) * 17, -14, 14),
  };
}
