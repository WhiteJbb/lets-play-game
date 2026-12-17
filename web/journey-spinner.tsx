import { ArrowRight } from "lucide-react";
import { useRef, type CSSProperties, type Ref } from "react";

// The printed values map directly to the authoritative d10 roll. Sector 1 is
// centered on the fixed top pointer; rotation subtracts 36° for every next face.
const POINT = Array.from({ length: 10 }, (_, i) => i);
const INK = ["#834539", "#2d535a", "#35604e", "#71563c", "#3f4e69"];
const polar = (degrees: number, radius: number) => {
  const a = ((degrees - 90) * Math.PI) / 180;
  return [112 + radius * Math.cos(a), 112 + radius * Math.sin(a)];
};
const wedge = (index: number) => {
  const from = polar(index * 36 - 18, 95);
  const to = polar(index * 36 + 18, 95);
  return `M112 112 L${from.join(" ")} A95 95 0 0 1 ${to.join(" ")} Z`;
};

function PrintedWheel({
  value,
  phase,
  duration,
  elapsed,
}: {
  value?: number;
  phase: "ready" | "waiting" | "spinning" | "landed";
  duration?: number;
  elapsed?: number;
}) {
  // Preserve the animation's original clock if the surrounding UI re-renders.
  const spinOffset = useRef(elapsed ?? 0);
  return (
    <span className="journeySpoolPiece" aria-hidden="true">
      <svg
        className="journeySpoolDisc"
        viewBox="0 0 224 224"
        focusable="false"
        style={
          {
            "--spin-destination": `${1080 - ((value ?? 1) - 1) * 36}deg`,
            "--spin-duration": `${duration ?? 820}ms`,
            "--spin-elapsed": `${-spinOffset.current}ms`,
          } as CSSProperties
        }
      >
        <circle cx="112" cy="112" r="110" fill="#2c211b" />
        <circle cx="112" cy="112" r="108" fill="#9d7446" />
        <circle
          cx="112"
          cy="112"
          r="104"
          fill="#211b17"
          stroke="#deba7b"
          strokeWidth="1.5"
        />
        <circle cx="112" cy="112" r="100" fill="#655038" />
        {POINT.map((index) => {
          const [x, y] = polar(index * 36, 75);
          return (
            <g key={index} data-sector={index + 1}>
              <path
                d={wedge(index)}
                fill={
                  phase === "landed" && value === index + 1
                    ? "#f1cf83"
                    : INK[index % INK.length]
                }
                stroke="#d5b785"
                strokeWidth="1.2"
              />
              <text
                x={x}
                y={y}
                transform={`rotate(${index * 36} ${x} ${y})`}
                fill={
                  phase === "landed" && value === index + 1
                    ? "#2a2018"
                    : "#fff5dc"
                }
                fontSize="20"
                fontWeight="800"
                textAnchor="middle"
                dominantBaseline="central"
              >
                {index + 1}
              </text>
            </g>
          );
        })}
        <circle
          cx="112"
          cy="112"
          r="94.5"
          fill="none"
          stroke="#e1c389"
          strokeWidth="1.5"
        />
        <circle
          cx="112"
          cy="112"
          r="50"
          fill="#241d19"
          stroke="#9d7446"
          strokeWidth="2"
        />
        <circle
          cx="112"
          cy="112"
          r="45"
          fill="#373027"
          stroke="#dbb97c"
          strokeWidth="1"
        />
      </svg>
      <span className="journeySpoolNeedle" />
      <span className="journeySpoolHub">
        {phase === "landed" ? (
          <b>
            {value}
            <small>칸</small>
          </b>
        ) : (
          <i />
        )}
      </span>
    </span>
  );
}

export function JourneySpinner({
  phase,
  value,
  duration,
  elapsed,
  buttonRef,
  onRoll,
}: {
  phase: "ready" | "waiting" | "spinning" | "landed";
  value?: number;
  duration?: number;
  elapsed?: number;
  buttonRef?: Ref<HTMLButtonElement>;
  onRoll?: () => void;
}) {
  const physical = (
    <PrintedWheel
      value={value}
      phase={phase}
      duration={duration}
      elapsed={elapsed}
    />
  );
  return phase === "ready" || phase === "waiting" ? (
    <button
      ref={buttonRef}
      className="journeySpinner journeySpinnerReady"
      type="button"
      data-spinner={phase}
      aria-label="회전판 돌리기"
      aria-disabled={phase === "waiting" || undefined}
      onClick={phase === "ready" ? onRoll : undefined}
    >
      {physical}
      <span className="journeySpoolAction">
        {phase === "waiting" ? "결과 확인 중…" : "회전판 돌리기"}
        <ArrowRight size={17} aria-hidden="true" />
      </span>
    </button>
  ) : (
    <div className="journeySpinner journeySpinnerMotion" data-spinner={phase}>
      {physical}
    </div>
  );
}
