# LUCKY SIX — 독립 서버 버전

실제 현금 결제 및 현금 환전이 없는 가상머니 복권 게임. 기존 LUCKY SIX 사이트의 추첨·스크래치·공통 순위·닉네임·구매 내역 UI와 확률 로직을 이전한 독립 Node.js 앱입니다. 기존 Sites 서비스에는 변경을 가하지 않았으며 이 버전의 DB는 새로 시작합니다. 기존 사용자 데이터의 계정 연결과 이전은 별도 작업입니다.

## 실행 및 테스트

Node.js 24.13 이상.
```bash
npm ci
npm run build
npm test
npm start
```
로컬 주소는 http://localhost:10000 입니다. Google 설정 없이도 게스트로 시작할 수 있습니다.

## Google 로그인

Google Cloud Console에서 OAuth 웹 애플리케이션 클라이언트를 만들고 동의 화면을 설정합니다. 실제 서비스 URL이 결정된 다음 해당 URL에 `/auth/google/callback`을 붙인 주소를 승인된 리디렉션 URI로 등록해야 합니다. 예: `https://your-game.example/auth/google/callback`.
서버의 환경변수 또는 보안 비밀 설정 화면에 다음 값을 입력합니다. 실제 비밀을 Git에 커밋하거나 공개적으로 공유하지 마십시오.

- APP_ORIGIN: 배포 사이트의 정확한 HTTPS origin(끝에 슬래시 없음)
- GOOGLE_CLIENT_ID: 생성한 OAuth 클라이언트 ID
- GOOGLE_CLIENT_SECRET: 생성한 OAuth 클라이언트 보안 비밀
- NODE_ENV=production
- DATABASE_URL: Neon PostgreSQL을 연결하는 비밀 URL. 운영 모드에서 필수이며 외부 영구 DB를 사용합니다.
- DB_PATH: 로컬 개발용 SQLite 파일 경로 (운영에서는 사용하지 않음)
- PORT: 배포 환경에서 자동 지정하는 포트

Google OAuth ID 토큰 서명·발급자·대상·만료·nonce 검증과 state 검증, PKCE를 사용합니다. 닉네임은 Google 계정 이름이 아니라 신규 계정 생성 시 무작위 지정합니다.
게스트는 서버에서 임의 식별자와 30일 유효한 세션을 발급받으며, 브라우저 쿠키를 삭제하거나 로그아웃·세션 만료 시 기록을 복구할 수 없습니다. 게스트에서 Google 계정으로 자산을 이관하는 기능은 아직 없습니다.

## 배포

독립 Node 웹서버에 아래 설정으로 배포:
- 빌드 명령: `npm ci && npm run build`
- 시작 명령: `npm start`
- 헬스 체크: `/healthz`
- 영구 저장소: 무료 Neon PostgreSQL 프로젝트를 생성한 뒤 연결 문자열을 Render 환경 변수 DATABASE_URL에 입력합니다. 서비스 재배포·일시 중지에도 사용자 기록은 데이터베이스에 유지됩니다.
- 서버 1개 인스턴스로 운영합니다. PostgreSQL 트랜잭션 및 advisory lock으로 자산 변경과 회차 정산이 충돌하지 않도록 처리합니다.
- Render의 무료 웹 서비스와 Neon 무료 PostgreSQL 프로젝트 사용을 기본으로 합니다. 무료 요금제의 사용량 한도와 휴면에 따른 대기시간이 있으므로 운영 전 각 계정의 무료 요금제 및 결제 정책을 확인합니다. 유료 자원은 승인 없이 만들지 않습니다.
- OAuth 준비가 끝나기 전 Google 로그인 버튼은 비활성화 표시가 됩니다.

## 검증 결과
- TypeScript 검사, 프로덕션 프런트엔드 빌드 확인
- 게스트 2명 세션과 가상머니 분리, 닉네임 수정, 수동 복권 구매, 스크래치 구매/공개 및 타 계정 접근 차단, 로그아웃, CSRF 방어 자동 테스트
- 테스트 RSA 키를 이용한 Google ID 토큰 검증(정답/변조/발급자/대상/nonce/만료), Google OAuth 리디렉션 구성 확인
- 실제 PostgreSQL 엔진(PGlite)에서 스키마, 게스트 세션, 구매·차감, 스크래치 당첨금, 순위용 집계, OAuth state 삭제 SQL 검증
- 실제 Google 계정 로그인, Neon 연결, 외부 호스팅, 기존 Sites DB 데이터 이전 및 대규모 부하 테스트는 미완료

이 패키지는 실제 호스팅 설정 전의 독립 배포 준비본입니다.

## Company growth prototype (v0.1)

The home screen is now the company dashboard. Existing Google and guest sessions,
player balances, historic lotto orders/results, and scratch orders remain in the
same database; new tables use the `ls_` prefix. The legacy sales/reset endpoints
are closed; existing prizes still settle according to their original rules.

- Google accounts can found/join a cafe or convenience store (up to 8 members),
  choose two short daily operations, earn GP and reputation, queue upgrades, and
  request listing after seven settled days and cooperation requirements.
- Separate seasonal IC accounts (10,000 each) trade system-quoted fictional
  stocks. Price changes use public performance and reputation, capped at 5% in
  the formula before price rounding. Volume does not affect the quote.
- Korea time 09:00 = UTC 00:00; the persisted clock catches up missed days on
  startup/request. The running process schedules the next boundary. Free hosts
  can sleep; without a dedicated scheduler the draw may be finalized on wake.
- New daily lottery: 300 VC, five tickets/day, fixed disclosed prizes. New 3x3
  scratch: 500 VC, three/day; outcomes are fixed at purchase. No VC/GP/IC
  transfers or cash payments. Old orders are retained.
- Guests can try missions, browse, and play the side games, but cannot create
  companies or trade. Google sign-in does not transfer guest assets.

The prototype uses the existing Node HTTP server and database-wide transactional
lock. Schema startup is additive and idempotent. Test with `npm test`,
`npx tsc --noEmit`, and `npm run build` (local SQLite integration, PostgreSQL
engine schema tests, and time-accelerated company/IPO/season tests).

## Shop operation prototype (v0.2)

The quiz mission routes were replaced by a 45-second tap-to-prepare / serve game.
Eight customer orders arrive five seconds apart; each has nine seconds of
patience. Wrong trays cost five score points, missed customers cost their order's
score. A successful delivery increases display-only sales and combo. The
server stores the generated plan and start time, checks bounded ordered input
events (strictly increasing millisecond timestamps), replays the simulation and awards at most
2,500 VC per qualifying shift. A shift consumes an attempt when started.
Two shift categories can contribute daily, two starts per category. One game
serves both industries and all focus categories for now. Prior mission scores
and company settlement formulas are retained; any unfinished old quiz is
replaced by a shop shift. Client inputs can still be automated: this is basic
consistency/duplicate protection, not proof of human play.

Anonymous play needs no account. Tutorial shop levels (one level per 12 served
orders), best score and served count are local to the browser and cannot
transfer into ranked companies or VC/IC. Authenticated users without a company
can use the same practice mode. Company members see estimated team performance,
reputation and GP at the next settlement; no actual GP is awarded twice.
Real results are accepted only after 45 seconds and within the two-minute
submission grace; the in-progress actions are preserved in session storage.
The 28-day season and existing side-game odds/limits are unchanged.
