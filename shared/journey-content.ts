export type JourneyProfession = "repair" | "creative" | "service" | "care" | "research" | "trade";
export type JourneyJob = { id: string; title: string; description:string; tags: JourneyProfession[]; track: "work" | "college"; requires?: {skill?:number;memory?:number;segment?:number}; salary: number };
const jobs = (
  entry: JourneyJob["track"],
  rows: readonly [string, string, JourneyProfession, number][],
): JourneyJob[] =>
  rows.map(([id, name, family, salary]) => ({
    id, title: name, description: name + "으로 일해요.",
    tags: [family], track: entry, salary,
  }));
const work = jobs("work", [
  ["mechanic", "정비사", "repair", 430],
  ["photographer", "동네 사진사", "creative", 380],
  ["bookkeeper", "시장 회계 담당", "trade", 415],
  ["transit", "마을버스 기사", "service", 425],
  ["paramedic", "응급 구조 요원", "care", 450],
  ["baker", "제빵사", "trade", 400],
  ["carpenter", "목수", "repair", 440],
  ["guide", "골목 해설사", "service", 390],
  ["gardener", "정원사", "care", 405],
  ["signmaker", "간판 제작자", "creative", 435],
]);
const study = jobs("college", [
  ["architect", "도시 건축가", "repair", 730],
  ["ecologist", "하천 연구원", "research", 665],
  ["editor", "출판 편집자", "creative", 650],
  ["therapist", "작업 치료사", "care", 700],
  ["analyst", "교통 데이터 분석가", "research", 755],
  ["curator", "전시 기획자", "creative", 680],
  ["conservator", "문화재 보존 전문가", "repair", 720],
  ["planner", "공공사업 기획자", "service", 710],
  ["cooperative", "협동조합 운영자", "trade", 620],
  ["biologist", "해양 생물 연구원", "research", 690],
]);
export const JOURNEY_TEST_JOBS = [...work.slice(0,2), ...study.slice(0,2)];
export const JOURNEY_JOBS = [...work, ...study];
export type JourneyHome = { id: string; title: string; description:string; price: number; sale: readonly [number,number] };
export const JOURNEY_HOMES: readonly JourneyHome[] = ([
  {id:"roof",title:"시장 위 옥탑집",price:700,sale:[550,950]},
  {id:"river",title:"강변 연립주택",price:1200,sale:[1050,1550]},
  {id:"hill",title:"언덕 벽돌집",price:1700,sale:[1450,2200]},
  {id:"rail",title:"철길 옆 복층집",price:850,sale:[650,1150]},
  {id:"court",title:"느티나무 마당집",price:1050,sale:[900,1350]},
  {id:"school",title:"학교 앞 테라스집",price:1100,sale:[1000,1300]},
  {id:"bridge",title:"다리 밑 작업실 주택",price:950,sale:[750,1250]},
  {id:"park",title:"공원 앞 다가구집",price:1400,sale:[1100,1850]},
  {id:"wharf",title:"부두 창고 개조 주택",price:1550,sale:[1250,2000]},
  {id:"studio",title:"도서관 옆 작은 집",price:1250,sale:[1150,1450]},
  {id:"light",title:"등대가 보이는 집",price:1900,sale:[1600,2400]},
  {id:"green",title:"온실이 딸린 집",price:1650,sale:[1500,1950]},
] as const).map(home=>({...home,description:"은퇴할 때 두 매각가 중 하나가 확정돼요."}));
export const JOURNEY_TEST_HOMES = JOURNEY_HOMES.slice(0, 3);

export type JourneyCondition = { segments?: number[]; jobTags?: JourneyProfession[]; spouse?: boolean; children?: number; home?: boolean; skill?: number; memory?: number };
export type JourneyEffect = { repair?:boolean; cash?: number; skill?: number; memory?: number };
export type JourneyOption = { id: string; label: string; effect: JourneyEffect; require?: JourneyCondition };
export type JourneyEvent = { id: string; title: string; description: string; condition?: JourneyCondition } & (
  | { mode: "immediate"; effect: JourneyEffect }
  | { mode: "choice"; options: readonly JourneyOption[] }
  | { mode: "held"; ability: "repair" | "career" }
);
const immediate = (id:string,title:string,detail:string,effect:JourneyEffect,requires?:JourneyCondition,trigger?:"repair"):JourneyEvent =>
  ({id,title,description:detail,mode:"immediate",effect:trigger ? {repair:true} : effect,condition:requires});
const choose = (id:string,title:string,detail:string,options:readonly JourneyOption[],requires?:JourneyCondition):JourneyEvent =>
  ({id,title,description:detail,mode:"choice",options,condition:requires});
const held = (id:string,title:string,detail:string,use:"repair"|"career"):JourneyEvent => ({id,title,description:detail,mode:"held",ability:use});
const option = (id:string,label:string,effect:JourneyEffect,requires?:JourneyCondition):JourneyOption =>
  ({id,label,effect,require:requires});
export const JOURNEY_TEST_EVENTS: readonly JourneyEvent[] = [
  held("repair-cover","수리비 보장권","차 수리비 사건이 나오면 이 카드 한 장으로 청구액을 없앨 수 있어요.","repair"),
  held("career-letter","이직 추천서","내 차례에 회전판을 돌리기 전에 현재 직업을 뺀 같은 진로의 카드에서 한 장을 뽑아요.","career"),
  immediate("repair-bill","차량 수리비","강변에서 멈춘 차를 견인했어요. 수리비 300이 나왔어요.",{cash:-300},undefined,"repair"),
  choose("night-sign","야시장 간판 의뢰","직접 만들거나 솜씨 좋은 사람을 연결할 수 있어요.",[
    option("build","직접 제작 · 350 받기",{cash:350},{skill:2}),option("broker","제작자 연결 · 150 받기",{cash:150}),
  ]),
  choose("harbor-exhibit","항구 사진전","지난 여행에서 모은 추억을 작품으로 걸어요.",[
    option("sell","작품 판매 · 300 받기",{cash:300},{memory:3}),option("visit","전시 관람 · 추억 1",{memory:1}),
  ]),
  choose("flooded-books","침수된 동네 책방","잠긴 문을 고치거나 책 옮기는 봉사에 참여해요.",[
    option("repair","문 수리 · 250 받기",{cash:250},{jobTags:["repair"]}),option("volunteer","책 옮기기 · 역량 1",{skill:1}),
  ]),
  immediate("market-deposit","장바구니 보증금","지난번 빌린 시장 바구니를 돌려주고 보증금을 받았어요.",{cash:70}),
  immediate("hill-walk","동네 지도에 없는 길","지름길 대신 할머니가 가리킨 계단으로 올라 일몰을 봤어요.",{memory:1}),
  choose("repair-class","무료 공구 수업","일을 쉬고 참여하려면 대체 인력 비용이 들어요.",[
    option("learn","대체 근무 부탁 · 100 내고 역량 2",{cash:-100,skill:2}),option("watch","짧게 구경 · 추억 1",{memory:1}),
  ]),
  immediate("child-shoes","작아진 운동화","아이 신발을 물려주고 이웃과 산책했어요.",{memory:2},{children:1}),
  immediate("joint-shift","함께 여는 주말 가판대","배우자와 교대로 가판대를 열어 작은 몫을 챙겼어요.",{cash:180},{spouse:true}),
  choose("roof-leak","천장 누수","집주인이라 수리 결정을 직접 내려야 해요.",[
    option("seal","지붕 보수 · 220 내고 역량 1",{cash:-220,skill:1}),option("patch","응급 작업 · 120 내기",{cash:-120}),
  ],{home:true}),
];


type Episode = readonly [id:string,title:string,description:string,effects:JourneyEffect, gate?: Omit<JourneyCondition,"segments">];
const district = (segment:number, rows:readonly (Episode|JourneyEvent)[]): JourneyEvent[] => rows.map((row) => {
  if ("mode" in row) return {...row, condition:{...row.condition,segments:[segment]}};
  const [id,title,description,effect,gate] = row;
  return immediate(id,title,description,effect,{segments:[segment],...gate});
});
const stories = [
  ...district(1,[
    ["lost-pass","주운 학생증","학생증을 돌려주러 갔다가 학생식당에서 동네 친구를 만났어요.",{memory:2}],
    ["sample-job","주말 시식 아르바이트","혼잡한 시장에서 줄을 정리하고 일당을 받았어요.",{cash:180},{jobTags:["service"]}],
    ["open-lab","열린 실험실","계측기를 빌리고 센서를 고치는 법을 배웠어요.",{skill:2},{jobTags:["research"]}],
    ["umbrella","우산 보관함","분실물 보관함의 우산으로 비를 함께 피했어요.",{memory:1}],
    ["overbook","겹친 근무","동료 대신 근무를 서고 버스 막차를 놓쳤어요.",{cash:-90,skill:1}],
    ["safety-drill","야간 안전 교육","대피 지도를 그리고 위험 지점을 표시했어요.",{skill:2},{jobTags:["care"]}],
    ["secondhand-tools","중고 공구 공동구매","공구를 사서 정비 연습을 시작했어요.",{cash:-150,skill:2},{jobTags:["repair"]}],
    ["notice-drawing","동아리 벽보","벽보를 그려 종이값과 사례비를 받았어요.",{cash:110,memory:1},{jobTags:["creative"]}],
    ["warehouse-count","재고 장부 오류","중복 입고를 찾아내고 정산 수당을 받았어요.",{cash:170,skill:1},{jobTags:["trade"]}],
    ["orientation","동네 오리엔테이션","새 친구와 골목을 돌며 지도에 없는 샛길도 익혔어요.",{memory:1,skill:1}],
    ["wrong-platform","반대편 승강장","잘못 탄 기차에서 내리고 표를 다시 샀어요.",{cash:-80}],
    choose("lunch-trade","도시락 교환","동네 친구가 다음 점심에 도시락을 서로 바꿔 먹자고 했어요.",[
      option("share","오늘 도시락 나누기 · 추억 2",{memory:2}),
      option("plan","장보기 순번표 만들기 · 역량 1과 추억 1",{skill:1,memory:1}),
    ]),
  ]),
  ...district(2,[
    ["heat-mapping","폭염 그늘 지도","한낮 보행로를 측정해 시원한 장소를 새로 찾았어요.",{skill:2},{jobTags:["research"]}],
    ["broken-handrail","흔들리는 난간","난간을 보수해 공임을 받고 시장 손님 통행을 도왔어요.",{cash:220,skill:1},{jobTags:["repair"]}],
    ["rehearsal","폐점 후 첫 공연","비어 있는 가게에서 작은 무료 공연을 열었어요.",{memory:2},{jobTags:["creative"]}],
    ["bus-tour","막차 연장 시범","늦게 퇴근하는 주민에게 새 노선을 안내했어요.",{cash:140,memory:1},{jobTags:["service"]}],
    ["balcony-garden","공용 화단 교육","서로 다른 작물을 심고 관수표를 작성했어요.",{skill:2},{jobTags:["care"]}],
    ["bargain-coupon","단골 가게 외상 장부","외상 거래를 정산해 밀린 판매 대금을 받았어요.",{cash:230},{jobTags:["trade"]}],
    ["overflow","불어난 개천","퇴근길에 발이 젖어 신발을 말리고 버스비를 냈어요.",{cash:-90,memory:1}],
    ["quiet-shift","빌린 독서실 자리","동료와 공부법을 나누고 문제집을 건네받았어요.",{skill:2}],
    ["battery","고장 난 보조 배터리","공용 충전기를 마련하며 예산을 조금 썼어요.",{cash:-80,skill:1}],
    ["festival-rope","축제 줄다리기","낯선 팀에 끼어 마지막까지 줄을 잡았어요.",{memory:2}],
    ["overtime-forum","현장 발표회","다른 작업자의 시행착오를 검토해 사례비를 받았어요.",{cash:200,skill:1},{skill:2}],
    choose("ferry-note","나룻배 우편함","나루지기가 우편함을 맡아 줄 사람도 찾고 있어요.",[
      option("write","미래의 나에게 편지 쓰기 · 추억 3",{memory:3}),
      option("map","강 건너 배달 지도 만들기 · 역량 2와 추억 1",{skill:2,memory:1}),
    ]),
  ]),
  ...district(3,[
    ["date-receipt","첫 데이트 영수증","함께 먹은 저녁값을 내고 영수증을 앨범에 붙였어요.",{cash:-140,memory:3},{spouse:true}],
    ["family-bicycle","두 사람의 자전거","부부가 서로 고쳐 탄 자전거로 다리 건너까지 갔어요.",{skill:1,memory:2},{spouse:true}],
    ["solo-pantry","혼자 꾸린 찬장","자취생 공동구매를 시작해 식재료 낭비를 줄였어요.",{cash:100,skill:1},{spouse:false}],
    ["rooftop-screen","옥상 심야 극장","혼자 온 이웃과 오래된 영화를 봤어요.",{memory:3},{spouse:false}],
    ["small-refund","공사 소음 환급","잠을 깨운 야간 공사에 주민과 공동 민원을 냈어요.",{cash:130}],
    ["craft-fair","손목시계 수선대","오래된 시계 몇 개를 수리해서 주인에게 돌려줬어요.",{cash:190,memory:1},{jobTags:["repair"]}],
    ["bridge-story","다리 밑 생활사","사라진 강변 마을의 이야기를 녹음했어요.",{memory:3},{jobTags:["creative"]}],
    ["meal-tray","동네 급식 배달","급식 동선을 바꿔 거동이 불편한 이웃을 더 빨리 만났어요.",{skill:2},{jobTags:["care"]}],
    ["old-maps","침수 지도 대조","서로 다른 해의 수위 기록을 맞춰 대피로를 다시 그렸어요.",{cash:180,skill:1},{jobTags:["research"]}],
    ["basket-sale","교환 장터 매입","팔리지 않은 천을 매입해 공동 재고로 넘겼어요.",{cash:160},{jobTags:["trade"]}],
    ["bike-course","자전거 통학 교실","처음 타는 학생이 혼자 멈춰 설 때까지 도왔어요.",{memory:2,skill:1},{jobTags:["service"]}],
    ["letters-box","장롱 속 엽서","어릴 적 약속을 쓴 엽서를 찾아 사진으로 남겼어요.",{memory:3},{memory:2}],
  ]),
  ...district(4,[
    ["swings","그네 대기표","아이와 차례표를 그리고 동네 놀이터에 걸었어요.",{skill:1,memory:2},{children:1}],
    ["midnight-pharmacy","자정 약국","예비 약을 사러 먼 약국까지 다녀왔어요.",{cash:-160,memory:1},{children:1}],
    ["read-aloud","그림책 낭독회","낭독 순서를 짜서 말하기 어려운 아이도 참여했어요.",{skill:1,memory:3},{jobTags:["care"]}],
    ["meal-prep","주말 반찬 순번","배우자와 반찬을 만들어 공동 보육 모임에 가져갔어요.",{memory:3},{spouse:true}],
    ["yard-floor","마당 배수로","직접 수평을 맞추고 물이 고이던 마당을 정리했어요.",{cash:-140,skill:2},{home:true}],
    ["boiler-check","보일러 점검표","노후 부품을 먼저 찾아 교체 비용을 줄였어요.",{cash:100,skill:1},{home:true,skill:2}],
    ["tenant-meeting","세입자 회의","월세 만료일과 보증금 반환 조건을 이웃과 정리했어요.",{skill:2},{home:false}],
    ["spring-portrait","봄 가족사진","촬영 소품을 빌려 아이의 첫 가족사진을 남겼어요.",{cash:-120,memory:3},{children:1}],
    ["moving-sale","이사 전 벼룩시장","처분하려던 짐을 필요한 사람에게 팔았어요.",{cash:150},{home:false}],
    ["workshop-demo","공방 첫 공개일","만든 물건을 손님에게 처음 보여주고 주문을 받았어요.",{cash:260,memory:1},{skill:2}],
    ["tree-record","동네 나무 표찰","나무 이름이 틀린 표찰을 조사해 새 표찰을 만들었어요.",{skill:2},{jobTags:["research"]}],
    ["kite","종이 연","공원 잔디밭에서 한 번도 못 날렸던 연을 띄웠어요.",{memory:2}],
  ]),
  ...district(5,[
    ["shop-safety","시장 누전 점검","점포 세 곳의 배선을 조사해 위험한 전선을 교체했어요.",{cash:260},{jobTags:["repair"]}],
    ["mutual-aid","재해 상호부조 신청","피해가 큰 가게에 신청서를 써줬어요.",{skill:2,memory:1},{jobTags:["service"]}],
    ["donation-pantry","잉여 도시락 냉장고","가게마다 남는 도시락을 안전하게 모아 나눴어요.",{memory:3},{jobTags:["care"]}],
    ["poster-license","포스터 재사용 허가","축제 포스터를 재인쇄하는 대가를 받았어요.",{cash:230},{jobTags:["creative"]}],
    ["payment","거래처 정산 지연","기한이 지난 대금 대신 판매 장소를 한 달 빌렸어요.",{cash:-180,skill:2},{jobTags:["trade"]}],
    ["forecast","강수량 예측표","날씨 때문에 취소되는 장터를 줄여 조사 수당을 받았어요.",{cash:250,skill:1},{jobTags:["research"]}],
    ["opening-box","오픈 행사 꽃상자","이웃 가게에 꽃을 선물하고 오랫동안 주문 정보를 나눴어요.",{cash:-150,memory:3}],
    ["blind-audit","익명 점검단","가격표와 영수증 차이를 정리해 시정 보상을 받았어요.",{cash:190},{skill:3}],
    ["afterschool-visit","방과 후 가게 체험","아이가 계산대에서 손님 한 명을 직접 응대했어요.",{memory:3},{children:1}],
    ["evening-stock","둘이 센 재고","배우자와 늦게 남은 재고를 확인해 잃어버린 송장을 찾았어요.",{cash:180},{spouse:true}],
    ["trader-meal","상인의 공동 식사","서로 이름도 몰랐던 점포 주인과 처음으로 밥을 먹었어요.",{memory:2}],
    ["flood-stock","젖은 상자","비 때문에 종이 포장을 바꾸고 손실 처리법을 배웠어요.",{cash:-130,skill:1}],
  ]),
  ...district(6,[
    ["invalid-transfer","잘못 보낸 송금","수취인과 연락해 돌려받고 은행 이체 기록을 익혔어요.",{skill:1}],
    ["roof-lease","옥상 안테나 사용료","옥상 관리에 협력하고 사용료를 받았어요.",{cash:210},{home:true}],
    ["cadastral-map","필지 경계 이견","옛 도면을 확인해 이웃과 경계 표지 위치를 합의했어요.",{cash:-170,skill:2},{home:true}],
    ["pier-investigation","부두 안전 조사","노후 계단을 조사한 결과 설명회에서 자료를 발표했어요.",{cash:260,skill:1},{jobTags:["research"]}],
    ["coverage-counsel","주민 보장 안내","보상 대상과 제외 항목을 풀어서 설명했어요.",{memory:2,skill:1},{jobTags:["service"]}],
    ["care-calendar","돌봄 달력 만들기","가족마다 가능한 시간을 맞춰 한 달 돌봄표를 만들었어요.",{memory:3},{children:1}],
    ["tenant-share","공용 창고 지분","사용하지 않는 창고 자리를 이웃에게 양도했어요.",{cash:170},{home:false}],
    ["archive-sale","자료 기증 답례","옛 시장 사진과 연구 자료를 기증하고 답례를 받았어요.",{cash:140,memory:2},{memory:3}],
    ["two-signatures","가족 재정 대화","함께 지키고 싶은 한 가지를 정해 부부의 가계부 첫 장에 썼어요.",{memory:3},{spouse:true}],
    ["invoice-guide","청구서 공개 검토","알기 어려운 수수료를 찾아 정리했어요.",{cash:240},{jobTags:["trade"]}],
    ["tax-class","시민 세금 수업","첫 고지서에서 읽지 못했던 항목을 정리했어요.",{cash:-80,skill:2}],
    ["access-ramp","낮은 경사로 견적","턱이 걸림돌인 집을 찾아 경사로를 설치하는 프로젝트에 참여했어요.",{cash:240,memory:1},{jobTags:["repair"]}],
  ]),
  ...district(7,[
    ["light-tour","등대 공개일","예전 등대지기의 하루를 들으며 탑에 올라갔어요.",{memory:3}],
    ["coastal-bench","해풍을 견딘 벤치","벗겨진 도장을 보수하고 이름을 새기지 않은 채 남겼어요.",{cash:200,memory:1},{jobTags:["repair"]}],
    ["sea-class","조간대 생물 교실","물때를 계산해 아이들에게 작은 생물을 보여줬어요.",{skill:2,memory:2},{jobTags:["research"]}],
    ["family-signal","등대로 보낸 신호","아이와 신호 깃발로 서로의 이름을 보냈어요.",{memory:4},{children:1}],
    ["two-sunsets","마지막 항구 산책","배우자와 아침 일터로 향했던 다리를 먼 곳에서 다시 봤어요.",{memory:4},{spouse:true}],
    ["capstone","마지막 지역 공연","그동안 모은 이야기를 무대에 올리고 사례비를 받았어요.",{cash:400,memory:1},{jobTags:["creative"],memory:3}],
    ["coast-clean","풍랑 다음 날","해안 정리 장비를 부담하고 자원봉사에 참여했어요.",{cash:-220,memory:3}],
    ["sailing-license","면허 갱신 검사","배를 몰 때 알게 된 안전 규칙을 기록하고 갱신료를 냈어요.",{cash:-160,skill:2}],
    ["arrival-sign","환영 안내판","새로 들어오는 은퇴자에게 필요한 길 안내를 덧붙였어요.",{memory:3},{jobTags:["service"]}],
    ["school-fund","항구 학교 장학 장터","모은 여행 물건을 팔아 기부하고 작은 교통비만 받았어요.",{cash:100,memory:3},{memory:2}],
    ["final-inspection","마지막 인수인계","후임에게 점검 요령을 넘겨주고 마무리 수당을 받았어요.",{cash:250,skill:1},{skill:3}],
    ["salt-window","소금기가 낀 창틀","마지막 작업의 창틀을 교체하며 부품값을 부담했어요.",{cash:-240,skill:1},{home:true}],
  ]),
];

const dilemmas: readonly JourneyEvent[] = [
  choose("market-oven","새벽 공동 오븐","가게 두 곳이 같은 시간에 굽기를 원해요.",[
    option("coordinate","공동 시간표 짜기 · 역량 2",{skill:2}),
    option("deliver","이른 배달 맡기 · 180 받기",{cash:180},{jobTags:["service"]}),
    option("learn","직접 배워두기 · 90 내고 역량 3",{cash:-90,skill:3}),
  ],{segments:[1,2]}),
  choose("apron-pattern","앞치마 공동 주문","동네 가게 세 곳이 새 앞치마 무늬를 찾고 있어요.",[
    option("sketch","견본 제작 · 270 받기",{cash:270,skill:1},{jobTags:["creative"]}),
    option("barter","낡은 원단 수거 · 역량 1",{skill:1}),
  ],{segments:[2,5]}),
  choose("returned-parcel","반송된 소포","맞은편 동네의 같은 주소로 지난달 선물이 갔어요.",[
    option("visit","직접 걸어가기 · 추억 2",{memory:2}),
    option("resend","재발송하기 · 60 내고 역량 1",{cash:-60,skill:1}),
  ]),
  choose("winter-playroom","빈 점포 놀이방","추위에 뛰어놀 곳이 없어서 아이들이 가게 앞에 모였어요.",[
    option("fund","점포 하루 대여 · 210 내고 추억 4",{cash:-210,memory:4},{children:1}),
    option("carpet","바닥 매트 나르기 · 역량 1과 추억 1",{skill:1,memory:1}),
  ],{segments:[4,5]}),
  choose("roommate-workbench","공용 작업대","쓰지 않는 공간에 수평을 잡아 공용 작업대를 들여놓으려 해요.",[
    option("host","공간 빌려주기 · 230 받기",{cash:230},{home:true}),
    option("build","함께 조립하기 · 역량 2와 추억 1",{skill:2,memory:1}),
  ],{segments:[4]}),
  choose("pier-sound","항구 소리 수집","도시 소리 기록을 남길 사람이 부족해요.",[
    option("archive","녹음 자료 기증 · 320 받기",{cash:320},{memory:4}),
    option("walk","함께 소리 산책 · 추억 2",{memory:2}),
  ],{segments:[6,7]}),
];
// Original everyday milestones; available to both career routes in each district.
// Each district adds the same bounded +220/-180 cash exposure, not a career buff.
export const JOURNEY_LIFE_MOMENTS: readonly JourneyEvent[] = [
  ...district(1, [
    ["life-first-project", "첫 프로젝트 마무리", "함께 끝낸 첫 일의 성과금을 받고 배운 것을 정리했어요.", {cash:220,skill:1,memory:2}],
    ["life-moving-boxes", "첫 이삿짐", "내 방에 필요한 물건을 사고 친구들과 밤새 정리했어요.", {cash:-180,skill:1,memory:2}],
    choose("life-first-weekend", "첫 주말은 내 시간", "바빴던 한 주 끝에 온전히 쉴 하루가 생겼어요.", [option("rest","집에서 요리하기 · 추억 2",{memory:2}), option("class","하루 수업 · 120 내고 역량 2, 추억 1",{cash:-120,skill:2,memory:1})]),
  ]),
  ...district(2, [
    ["life-team-award", "팀의 작은 수상", "동료들과 함께 만든 결과물이 동네 공모전에서 선정됐어요.", {cash:220,skill:1,memory:2}],
    ["life-lost-bag", "돌아온 여행 가방", "멀리 잘못 간 가방을 찾아 배송료를 내고 짐 목록을 만들었어요.", {cash:-180,skill:1,memory:2}],
    choose("life-old-friend", "오래된 친구의 초대", "오랜만에 만난 친구가 함께 새 취미를 시작하자고 해요.", [option("walk","동네 산책 · 추억 3",{memory:3}),option("start","작은 도구 구입 · 150 내고 역량 3",{cash:-150,skill:3})]),
  ]),
  ...district(3, [
    ["life-memory-sale", "추억 장터", "안 쓰는 물건에 얽힌 이야기를 적어 작은 장터를 열었어요.", {cash:220,skill:1,memory:2}],
    ["life-anniversary", "소중한 날의 식탁", "가까운 사람들을 초대해 손수 차린 저녁을 함께 먹었어요.", {cash:-180,skill:1,memory:2}],
    choose("life-photo-day", "오늘을 남기는 방법", "지금 모습을 훗날 다시 볼 수 있게 남기려고 해요.", [option("letter","미래의 나에게 편지 · 추억 2, 역량 1",{memory:2,skill:1}),option("photo","기념 촬영 · 160 내고 추억 5",{cash:-160,memory:5})]),
  ]),
  ...district(4, [
    ["life-mentoring", "처음 맡은 멘토", "새로 온 이웃에게 생활 요령을 알려주고 활동비를 받았어요.", {cash:220,skill:1,memory:2}],
    ["life-home-feast", "모두의 집들이", "친구들이 각자 한 접시씩 가져와 늦게까지 이야기를 나눴어요.", {cash:-180,skill:1,memory:2}],
    choose("life-holiday", "휴일의 두 가지 계획", "반나절을 비워 오랜 계획 하나를 실행해요.", [option("garden","함께 텃밭 가꾸기 · 역량 2, 추억 2",{skill:2,memory:2}),option("outing","교외 나들이 · 200 내고 추억 6",{cash:-200,memory:6})]),
  ]),
  ...district(5, [
    ["life-return-client", "다시 찾아온 손님", "전에 도와준 사람이 다시 일을 맡기며 고마움을 전했어요.", {cash:220,skill:1,memory:2}],
    ["life-office-move", "책상 자리 바꾸기", "낡은 작업 환경을 정리하고 새 배치를 직접 완성했어요.", {cash:-180,skill:1,memory:2}],
    choose("life-reunion", "작은 동창 모임", "누가 더 성공했는지 대신 올해 재미있었던 일을 나누기로 했어요.", [option("host","진행 맡기 · 역량 1, 추억 3",{skill:1,memory:3}),option("gift","기념품 준비 · 140 내고 추억 5, 역량 1",{cash:-140,memory:5,skill:1})]),
  ]),
  ...district(6, [
    ["life-archive-fee", "오래 모은 기록", "수년간 남긴 생활 기록이 지역 전시 자료로 채택됐어요.", {cash:220,skill:1,memory:2}],
    ["life-weather-change", "갑자기 바뀐 날씨", "여행 일정을 바꾸며 추가 비용을 냈지만 새로운 길을 발견했어요.", {cash:-180,skill:1,memory:2}],
    choose("life-long-break", "긴 휴식의 계획", "지금 시간을 쓸지 다음 여행을 위해 준비할지 골라요.", [option("prepare","여행 지도 만들기 · 역량 3, 추억 1",{skill:3,memory:1}),option("depart","짧은 여행 · 240 내고 추억 7",{cash:-240,memory:7})]),
  ]),
  ...district(7, [
    ["life-last-lecture", "경험을 나누는 시간", "그동안 배운 일을 다음 세대에 전하며 강의료를 받았어요.", {cash:220,skill:1,memory:2}],
    ["life-time-capsule", "미래로 보내는 상자", "기억할 물건을 모아 작은 상자를 만들고 기념일을 정했어요.", {cash:-180,skill:1,memory:2}],
    choose("life-last-postcard", "마지막 엽서", "등대를 앞두고 고마운 사람들에게 연락하고 싶어졌어요.", [option("write","손편지 쓰기 · 추억 4, 역량 1",{memory:4,skill:1}),option("visit","직접 찾아가기 · 200 내고 추억 7, 역량 1",{cash:-200,memory:7,skill:1})]),
  ]),
];
export const JOURNEY_EVENTS: readonly JourneyEvent[] = [...JOURNEY_TEST_EVENTS,...stories,...dilemmas,...JOURNEY_LIFE_MOMENTS];

export function journeyContent(version: "starter-v1" | "city-v1" = "city-v1") {
  return version==="starter-v1"
    ? {jobs:JOURNEY_TEST_JOBS,homes:JOURNEY_TEST_HOMES,events:JOURNEY_TEST_EVENTS}
    : {jobs:JOURNEY_JOBS,homes:JOURNEY_HOMES,events:JOURNEY_EVENTS};
}
