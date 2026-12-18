import { nightBills, nightRules, won } from "../shared/night-market.ts";

export default function NightGuide() {
  return (
    <div className="nightGuide">
      <div className="ruleObjective">
        <strong>목표 전체</strong>
        <p>
          2–5명이 시작 현금 {won(nightRules.setup.cash)}으로 도시를 모아 최종
          순자산을 겨뤄요. 모든 원화는 게임용이에요.
        </p>
      </div>
      <section className="ruleSection">
        <h3 data-rule-section="turn" tabIndex={-1}>
          1. 내 차례를 시작해요
        </h3>
        <p>
          주사위 두 개의 합만큼 시계 방향으로 이동해요. 두 눈이 같아도 한 번 더
          굴리지 않아요. 일반 이동으로 출발 공항에 들어가거나 지나면{" "}
          {won(nightRules.setup.airportIncome)}을 한 번 받아요.
        </p>
      </section>
      <section className="ruleSection">
        <h3 data-rule-section="build" tabIndex={-1}>
          2. 토지를 먼저 사고, 나중에 다시 와서 지어요
        </h3>
        <p>
          미매입 도시는 토지만 매입해요. 내 말이 그 뒤 차례에 내 도시에 다시
          도착해야 한 단계 지을 수 있어요. 지나가기나 도시 정보 열기로는 건설할
          수 없어요.
        </p>
        <ul>
          {nightRules.improvements.map((row) => (
            <li key={row.level}>
              {row.name} {won(row.cost)} · 통행료 {won(row.extraRent)} 추가
            </li>
          ))}
        </ul>
        <p>
          예: 서울은 토지 {won(1200000)}, 처음 건설 {won(500000)}, 빌라가 서면
          통행료 {won(440000)}예요.
        </p>
      </section>
      <section className="ruleSection">
        <h3 data-rule-section="takeover" tabIndex={-1}>
          상대 도시는 통행료를 낸 뒤 인수할 수 있어요
        </h3>
        <p>
          통행료를 모두 낸 뒤, 남은 현금으로 상대 도시를 인수하거나 그냥 지나갈
          수 있어요. 인수가 전액은 기존 소유자에게 지급되고 건물 단계는
          그대로예요. 소유권 변경 즉시 연결 노선과 통행료도 다시 계산해요.
        </p>
        <p>
          인수가는{" "}
          <strong>
            땅 매입비 + 지금까지 지은 모든 단계의 건설비 합계의 150%
          </strong>
          를 1만원 단위로 올림한 금액이에요. 경매로 산 땅은 정가보다 높은
          낙찰가를 땅 매입비로 인정해요. 이후 인수 웃돈은 누적 비용에 다시
          더하지 않아요.
        </p>
        <p>
          예: 서울 땅 120만원 + 빌라 50만원 = 누적 170만원. 통행료 44만원을 먼저
          내고, 인수한다면 255만원을 추가로 기존 소유자에게 지급해요. 두 지출은
          별도예요.
        </p>
        <p>
          인수할 현금이 모자라면 지나갈 수만 있어요. 인수 때문에 자동으로
          대출받거나 도시를 팔지는 않아요. 파산한 방문자, 내 도시, 특별 칸에는
          인수 선택이 없어요.
        </p>
      </section>
      <section className="ruleSection">
        <h3 data-rule-section="routes" tabIndex={-1}>
          3. 전용기와 연결 노선
        </h3>
        <p>
          3·6·9라운드에는 주사위 대신 전용기로 지금 서 있지 않은 내 미완성 도시
          한 곳에 갈 수 있어요. 도착하면 건설할 수 있지만 공항 수입이나 중간 칸
          효과는 없어요. 한 쌍인 두 도시를 모두 소유하면 둘의 통행료에 각각{" "}
          {won(nightRules.pairReward.rentBonus)}을 더해요.
        </p>
      </section>
      <section className="ruleSection">
        <h3 data-rule-section="actions" tabIndex={-1}>
          4. 특별한 칸과 경매
        </h3>
        <p>
          여행 카드는 효과를 바로 적용해요. 환승권은 한 장만 갖고 다음 일반
          차례에 주사위 결과를 한 칸 줄이거나 늘릴 때 써요. 국제 박람회는{" "}
          {won(nightRules.specials.expoGrant)}, 세계 일주선은 3칸 또는 6칸
          앞으로 가요.
        </p>
        <p>
          경매장에 도착한 사람이 미매입 도시 한 곳을 올려요. 생존자는 12초 안에
          정가 이상을 {won(100000)} 단위로 한 번 몰래 입찰하거나 포기할 수
          있어요. 최고가가 같으면 경매장을 방문한 사람부터 순서가 빠른 사람이
          이겨요. 낙찰되어도 토지만 생겨요.
        </p>
      </section>
      <section className="ruleSection">
        <h3 data-rule-section="scoring" tabIndex={-1}>
          5. 지갑과 마지막 순위
        </h3>
        <p>
          액면가와 장수는 현재 현금을 보여주는 게임용 지폐예요. 부족한 권종은
          자동 환전해요. 지출에 현금이 부족하면 토지 정가와 지금까지 지은 건설비
          합계의 60%에 은행에 팔 수 있어요. 전부 팔아도 부족하면 남은 돈만
          지급하고 관전해요.
        </p>
        <p>
          시작할 때 받는 지폐:{" "}
          {nightBills.denominations
            .map(
              (amount, i) =>
                won(amount) + " " + nightBills.openingCounts[i] + "장",
            )
            .join(" · ")}
        </p>
        <p>
          인원별 16·14·12·10라운드를 끝내거나 한 명만 남으면 정산해요. 현금에
          보유 도시의 토지 정가와 건설비 합계의 80%를 더해 비교해요. 경매 웃돈은
          평가액에 들어가지 않아요. 같은 최종 순자산은 공동 우승이에요.
        </p>
      </section>
    </div>
  );
}
