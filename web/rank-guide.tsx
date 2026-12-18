import type { RankBadge } from "../shared/rank.ts";
import { TierPin } from "./tier-pin.tsx";
const steps = [
  ["bronze", "브론즈", "1,000 미만"],
  ["silver", "실버", "1,000"],
  ["gold", "골드", "1,200"],
  ["platinum", "플래티넘", "1,400"],
  ["diamond", "다이아", "1,600"],
  ["master", "마스터", "1,800"],
  ["grandmaster", "그랜드마스터", "2,000"],
] as const;
export function RankGuide({ badge }: { badge: RankBadge }) {
  return (
    <details className="rankGuide">
      <summary>배치·승급은 어떻게 정해지나요?</summary>
      <ol className="rankTierRoad" aria-label="티어별 시작 RP">
        {steps.map(([tier, name, rp]) => (
          <li key={tier} data-current={badge.tier === tier}>
            <TierPin tier={tier} />
            <strong>{name}</strong>
            <small>{rp}</small>
          </li>
        ))}
      </ol>
      <div className="rankGuideGrid">
        <section>
          <h4>01 · 게임별 5판 배치</h4>
          <p>
            처음은 1,100 RP. 배치 중에도 실점수는 움직이고, 5판 뒤 공개돼요.
            5승이라고 골드가 보장되지는 않아요. 윷놀이 개인·팀전은 별도예요.
          </p>
        </section>
        <section>
          <h4>02 · 경계를 넘으면 바로 승급</h4>
          <p>
            승급전·강등 보호 없이 점수대로 바뀌어요. 브론즈~다이아는 III → II →
            I. 골드는 1,200 / 1,267 / 1,334 RP가 경계예요. 시즌 최고 등급은
            보존돼요.
          </p>
        </section>
        <section>
          <h4>03 · 실력 점수와 플레이 경험은 별개</h4>
          <p>
            강한 상대에게 이기면 더 받고, 약한 상대에게 이기면 덜 받아요.
            다인전은 확인된 상대 관계만 계산해요. 전원 무승부는 0 RP, 같은
            팀끼리는 비교하지 않아요.
          </p>
        </section>
        <section>
          <h4>04 · 새 시즌에도 컬렉션은 그대로</h4>
          <p>
            한국 시각 1·4·7·10월에 새 시즌. 직전 시즌 배치를 마쳤으면 1,100과의
            차이 75%로 시작해 다시 5판 배치해요. 직전 시즌 배치가 없으면
            1,100부터예요. 일반전 20·랭크전 30 XP, 한국 시각 하루 최대 300.
            기권은 0 XP예요.
          </p>
        </section>
      </div>
    </details>
  );
}
