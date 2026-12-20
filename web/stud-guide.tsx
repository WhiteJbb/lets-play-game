import { BookOpen, Layers2, X } from "lucide-react";
import { useRef, useState } from "react";
import { ranks } from "../shared/games.ts";
import { classes, face, studHandPreview } from "../shared/stud-ranking.ts";
import { Card } from "./cards-art.tsx";
import { containDialogTab } from "./dialog-keyboard.ts";
import "./stud-guide.css";

const preferenceKey = "table05.stud.hand-assist";
export type StudPreview = ReturnType<typeof studHandPreview>;

export function useStudAssist() {
  const [enabled, setEnabled] = useState(() => {
    try {
      return localStorage.getItem(preferenceKey) === "on";
    } catch {
      return false;
    }
  });
  return {
    enabled,
    toggle() {
      const next = !enabled;
      setEnabled(next);
      try {
        localStorage.setItem(preferenceKey, next ? "on" : "off");
      } catch {
        // Scoped to the current table if storage is unavailable.
      }
    },
  };
}

const entries = [
  [
    9,
    "10s Js Qs Ks As",
    "같은 무늬의 10·J·Q·K·A. 스트레이트 플러시 중 가장 높아요.",
  ],
  [8, "5h 6h 7h 8h 9h", "같은 무늬이면서 숫자가 이어지는 카드 5장."],
  [7, "Qc Qd Qh Qs 4c", "같은 숫자 4장. 나머지 1장은 동점 비교에 써요."],
  [
    6,
    "8c 8d 8s Jc Jh",
    "같은 숫자 3장과 다른 숫자 2장. 먼저 3장 쪽 숫자를 비교해요.",
  ],
  [5, "Ad Jd 8d 6d 2d", "숫자와 상관없이 같은 무늬 5장."],
  [4, "4c 5d 6h 7s 8c", "무늬와 상관없이 숫자가 이어지는 카드 5장."],
  [3, "7c 7d 7h Qs 3d", "같은 숫자 3장. 나머지 높은 카드 2장을 함께 써요."],
  [2, "Kc Kd 5h 5s Jc", "같은 숫자 2장씩 두 쌍. 높은 쌍부터 비교해요."],
  [
    1,
    "9c 9h Ad Js 6d",
    "같은 숫자 2장 한 쌍. 나머지 높은 카드 3장을 함께 써요.",
  ],
  [0, "As Qh 9c 6s 3h", "다른 조합이 없으면 가장 높은 카드부터 비교해요."],
] as const;

const sample = (text: string) =>
  text
    .split(" ")
    .map((c) => "cdhs".indexOf(c.at(-1)!) * 13 + ranks.indexOf(c.slice(0, -1)));

function handLabel(preview: NonNullable<StudPreview>) {
  const { category, ranks: values, name, royal } = preview;
  if (royal) return name;
  if (category === 2 || category === 6)
    return face(values[0]) + "·" + face(values[1]) + " " + name;
  if (category === 4 || category === 5 || category === 8)
    return face(values[0]) + " 하이 " + name;
  return face(values[0]) + " " + name;
}

export function StudGuideControls({
  handLength,
  assist,
  preview,
}: {
  handLength: number;
  assist: ReturnType<typeof useStudAssist>;
  preview?: StudPreview;
}) {
  const [showing, setShowing] = useState(false);
  const guide = useRef<HTMLDialogElement>(null);
  const guideButton = useRef<HTMLButtonElement>(null);
  return (
    <>
      <div className="handCaption">
        <span className="studGuideReadout" role="status">
          {!assist.enabled ? (
            handLength + "장"
          ) : preview ? (
            <>
              <b>내 족보</b> {handLabel(preview)}
            </>
          ) : handLength ? (
            handLength + "장 · 족보는 5장부터"
          ) : (
            "이번 핸드에 받은 패 없음"
          )}
        </span>
        <button
          className="studGuideToggle"
          type="button"
          aria-pressed={assist.enabled}
          onClick={assist.toggle}
        >
          <Layers2 size={13} aria-hidden="true" /> 내 패 강조
        </button>
        <button
          className="studGuideToggle"
          type="button"
          aria-haspopup="dialog"
          ref={guideButton}
          onClick={() => {
            guide.current?.showModal();
            setShowing(true);
          }}
        >
          <BookOpen size={14} aria-hidden="true" /> 족보 보기
        </button>
      </div>
      <dialog
        ref={guide}
        className="studGuide"
        aria-labelledby="stud-guide-title"
        onKeyDown={containDialogTab}
        onClose={() => {
          setShowing(false);
          guideButton.current?.focus({ preventScroll: true });
        }}
      >
        <section className="studGuideSheet">
          <div className="studGuideHeader">
            <div>
              <p>세븐 카드 스터드</p>
              <h2 id="stud-guide-title">포커 족보</h2>
            </div>
            <button
              type="button"
              autoFocus
              onClick={() => guide.current?.close()}
              aria-label="족보 닫기"
            >
              <X size={21} aria-hidden="true" />
            </button>
          </div>
          {showing && (
            <div
              className="studGuideBody"
              role="region"
              aria-label="강한 순서대로 족보와 예시"
              tabIndex={0}
            >
              <p>
                받은 카드 중 가장 강한 <b>5장</b>으로 겨뤄요. 위에 있는
                족보일수록 강해요.
              </p>
              <ol role="list">
                {entries.map(([level, example, detail], i) => {
                  const current =
                    !!preview &&
                    (preview.royal ? 9 : preview.category) === level;
                  return (
                    <li key={level} aria-current={current || undefined}>
                      <small className="studGuideIndex" aria-hidden="true">
                        {String(i + 1).padStart(2, "0")}
                      </small>
                      <div className="studGuideDescription">
                        <strong>
                          {level === 9 ? "로열 플러시" : classes[level]}
                        </strong>
                        {current && <em>내 족보</em>}
                        <p>{detail}</p>
                      </div>
                      <div className="studGuideSample">
                        {sample(example).map((c) => (
                          <Card c={c} key={c} />
                        ))}
                      </div>
                    </li>
                  );
                })}
              </ol>
              <div className="studGuideNotes">
                <p>
                  <b>A의 순서</b> A는 보통 가장 높지만 A·2·3·4·5에서는 가장
                  낮아요. 이 조합은 6으로 끝나는 스트레이트에 져요.
                </p>
                <p>
                  <b>같은 족보</b> 조합 숫자부터, 필요하면 나머지 카드(키커)를
                  높은 순서로 비교해요. 무늬로 우열을 가리지 않으며 끝까지
                  같으면 팟을 나눠요.
                </p>
                <p>
                  <b>내 패 강조</b> 진한 실선은 조합을 이루는 카드, 점선은
                  승부에 들어가는 나머지 카드예요. 테두리 없는 카드는 이번
                  베스트 5에 쓰이지 않아요.
                </p>
              </div>
            </div>
          )}
        </section>
      </dialog>
    </>
  );
}
