# 공유 미리보기

## 구현

- `index.html` head에 Open Graph 기본 4종(title/type/image/url), 설명·사이트·언어·이미지 크기/형식/대체문구 및 Twitter large-image 메타데이터.
- `server/share-preview.ts`는 초기 HTTP HTML을 반환할 때 origin만 삽입. 클라이언트 JS 실행에 의존하지 않는다.
- 제목·설명·이미지는 공통 로비를 설명한다. 클릭 주소 og:url에는 공유된 링크의 유효한 방 코드 한 개만 보존하며, 나머지 쿼리·사용자명·좌석 키·인증 토큰은 넣지 않는다. GET/HEAD 모두 지원하고 crawler UA별 차별 응답 없음.
- 원래 `?room=ABCD23` URL을 리다이렉트하거나 바꾸지 않아 기존 입장 흐름 유지.
- 프로토콜은 Express의 기존 `TRUST_PROXY` 정책에 따른 `req.protocol`, 호스트는 정규식/URL 검증된 원래 Host만 사용. `X-Forwarded-Host` 무시. 출력은 attribute escaping. 잘못된 origin은 400. 원본 프록시는 Host를 유지해야 한다.
- HTML no-store. 버전 있는 공개 `/social/table-no-5-v1.jpg`는 1년 immutable 캐시. 아바타 등 기존 인증 경로와 분리. catch-all SPA 라우트는 추가하지 않는다.
- 인코딩한 index.html 별칭도 렌더링하여 raw origin placeholder 노출 방지. 이 메타데이터 삽입은 배포 Node 서버용이며 Vite 개발 서버는 공유 대상이 아니다.

## 이미지

`public/social/table-no-5-v1.jpg`: 1200×630, 약 113KB. TABLE NO. 5를 위해 새로 생성한 초록 펠트 테이블·카드·주사위 브랜드 일러스트. 다른 상용 게임의 이미지/로고/사진을 가져오지 않았다. 메시지 카드에서 제목이 읽히도록 대형 브랜드 글자를 사용한다. 앱 로비 레이아웃이나 카드게임 그래픽은 변경하지 않는다.

## 확인

`npm run build` 타입·빌드 통과.
`node --test tests/share-preview.test.ts tests/static-assets.test.ts`: 8/8 통과.
실제 `node server/index.ts`를 격리된 임시 SQLite로 실행해 초기 HTML, 초대 쿼리, 프록시 HTTPS, JPEG, Brotli JS, health, WebSocket 연결, debug 차단까지 확인했다.

- 일반 홈 / 실제 초대 쿼리 / index 및 인코딩 별칭의 초기 HTML 동일
- HTTPS trusted proxy, 비신뢰 forwarded proto, 악성 forwarded host 무시
- 악성 Host/잘못된 protocol 차단, localhost/IPv6/포트/punycode 허용
- 유효한 방 코드만 클릭 주소에 유지, 중복·잘못된 코드는 제거
- 비공개 쿼리 미노출, GET/HEAD, 캐시, unknown API/debug/dotfile 차단
- JPEG 실제 디코드 크기·형식·원본 byte 동일·조건부 304
- 기존 JS/CSS Brotli/gzip 정적 리소스 회귀

운영 서버 배포나 카카오톡/Discord에 실제 메시지를 보내지는 않았다. 공개 URL과 프록시 설정 및 각 서비스의 미리보기 캐시 상태에 따라 표시 시점이 달라질 수 있다.

## 근거

[Open Graph protocol](https://ogp.me/): 초기 head 메타데이터의 기본 네 항목 및 image의 type/width/height/alt.
