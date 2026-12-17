import unplaced from "./media/tier-pins/unplaced.webp";
import bronze from "./media/tier-pins/bronze.webp";
import silver from "./media/tier-pins/silver.webp";
import gold from "./media/tier-pins/gold.webp";
import platinum from "./media/tier-pins/platinum.webp";
import diamond from "./media/tier-pins/diamond.webp";
import master from "./media/tier-pins/master.webp";
import grandmaster from "./media/tier-pins/grandmaster.webp";

const pins = {
  unplaced,
  bronze,
  silver,
  gold,
  platinum,
  diamond,
  master,
  grandmaster,
};
export type TierPinId = keyof typeof pins;
const names: Record<TierPinId, string> = {
  unplaced: "미배치",
  bronze: "브론즈",
  silver: "실버",
  gold: "골드",
  platinum: "플래티넘",
  diamond: "다이아",
  master: "마스터",
  grandmaster: "그랜드마스터",
};
const order = [
  "grandmaster",
  "master",
  "diamond",
  "platinum",
  "gold",
  "silver",
  "bronze",
] as const;
export function tierPinId(tier?: string | null): TierPinId {
  const label = tier?.trim().toLowerCase();
  return (
    order.find((id) => label?.startsWith(id) || label?.startsWith(names[id])) ??
    "unplaced"
  );
}
export function TierPin({
  tier,
  className,
}: {
  tier?: string | null;
  className?: string;
}) {
  const id = tierPinId(tier);
  return (
    <img
      className={className}
      src={pins[id]}
      data-tier-pin={id}
      width={128}
      height={128}
      alt=""
      aria-hidden="true"
      draggable={false}
      decoding="async"
    />
  );
}
