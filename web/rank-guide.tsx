import { displayTiers } from "../shared/rank-scale.ts";
import type { RankBadge } from "../shared/rank.ts";
import { TierPin } from "./tier-pin.tsx";
export function RankGuide({ badge }: { badge: RankBadge }) {
  return (
    <details className="rankGuide">
      <summary>배치·승급은 어떻게 정해지나요?</summary>
      <ol className="rankTierRoad" aria-label="티어별 시작 RP">
        {displayTiers.map(({ tier, name, min }) => (
          <li key={tier} data-current={badge.tier === tier}>
            <TierPin tier={tier} />
            <strong>{name}</strong>
            <small>
              {tier === "bronze" ? "1,500 미만" : min.toLocaleString("ko-KR")}
            </small>
          </li>
        ))}
      </ol>
      <p className="rankMuted" role="note">
        점수 눈금과 획득·차감량을 1.5배로 맞췄어요. 승급에 필요한 실력과 판수는
        그대로예요. 대등한 1:1 원카드는 승리 +30 RP, 패배 −30 RP로 출발해요.
        과거 기록도 같은 눈금으로 보여요.
      </p>
      <div className="rankGuideGrid">
        <section>
          <h4>01 · 게임별 5판 배치</h4>
          <p>
            처음은 1,650 RP. 배치 중에도 실점수는 움직이고, 5판 뒤 공개돼요.
            5승이라고 골드가 보장되지는 않아요. 윷놀이 개인·팀전은 별도예요.
          </p>
        </section>
        <section>
          <h4>02 · 경계를 넘으면 바로 승급</h4>
          <p>
            승급전·강등 보호 없이 점수대로 바뀌어요. 브론즈~다이아는 III → II →
            I로 100 RP씩. 골드는 1,800 / 1,900 / 2,000 RP가 경계예요.
            마스터·그랜드마스터는 세부 등급이 없어요. 시즌 최고 등급은 보존돼요.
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
            한국 시각 1·4·7·10월에 새 시즌. 직전 시즌 배치를 마쳤으면 1,650과의
            차이의 약 75%로 시작해 다시 5판 배치해요. 직전 시즌 배치가 없으면
            1,650부터예요. 일반전 20·랭크전 30 XP, 한국 시각 하루 최대 300.
            기권은 0 XP예요.
          </p>
        </section>
      </div>
      <p className="rankMuted">
        RP는 정수로 표시해요. 소수점 아래를 버리므로 일부 점수는 건너뛰고,
        증감량은 표시된 전후 점수의 차이예요. 시즌 조정에도 같은 기준이
        적용돼요. 브론즈 III는 1,200 아래까지 이어지며 점수 하한은 없어요.
      </p>
    </details>
  );
}
