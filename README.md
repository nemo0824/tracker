# Tracker

홍보 링크 분석기. 홍보물(영상·QR·카톡 공유) 하나하나가 사람을 몇 명 데려왔는지 센다.
캠페인을 만들면 채널마다 짧은 링크(`/r/코드`)가 생기고, 그 링크를 연 사람 수를 봇을 빼고 보여 준다.
사이트에 SDK 한 줄을 붙이면 그 클릭이 **방문**으로, 방문 안의 지정 이벤트가 **전환**으로 이어져 캠페인마다 "클릭 → 방문 → 전환"이 보인다.

`pnpm create-app` 의 Next 템플릿에서 시작했다. 화면은 전부 `@nemo0824/ui` 부품과 `@nemo0824/tokens` 토큰으로 조립한다.

## 설치 전 준비 (디자인시스템 패키지 받기)

화면 부품 `@nemo0824/ui` · `tokens` · `hooks` · `eslint-config` 는 [nemo-ds](https://github.com/nemo0824/nemo-ds) 가
**GitHub Packages(비공개)** 에 올린 패키지다. 저장소의 `.npmrc` 는 "어디서 받는지"만 적고, **받을 권한(토큰)은 각자 컴퓨터에** 둔다.

1. GitHub CLI 로그인: `gh auth login -h github.com -p https -w -s repo,read:packages`
   (터미널에 나온 8자리 코드를 15분 안에 https://github.com/login/device 에 넣고 Authorize)
2. 토큰을 파일에 적지 않고 키체인에서 꺼내 쓰게 연결한다.
   ```sh
   echo '//npm.pkg.github.com/:_authToken=${GH_PKG_TOKEN}' >> ~/.npmrc
   echo 'export GH_PKG_TOKEN=$(gh auth token 2>/dev/null)' >> ~/.zshrc && source ~/.zshrc
   ```
3. `pnpm install`

| 증상                                                | 원인 · 대처                                                                                                     |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `401 Unauthorized` (`npm.pkg.github.com`)           | 토큰이 없다. `echo ${GH_PKG_TOKEN:+있음}` 이 비면 새 터미널을 열거나 `gh auth status` 로 로그인부터 다시        |
| `403 Forbidden` / `404 Not Found` (`@nemo0824/...`) | 그 패키지에 읽기 권한이 없는 계정. 패키지 주인(nemo0824)에게 권한 요청. 로그인에 `read:packages` 가 있는지 확인 |
| 이름이 `@nemo/...` 인 패키지를 못 찾음              | 옛 이름. 2026-12 에 `@nemo0824/*` 로 바뀌었다                                                                   |
| CI 에서만 401                                       | Actions 는 `GITHUB_TOKEN` 을 쓴다. 각 패키지 설정 → Manage Actions access 에 이 저장소를 추가                   |

## 빠른 시작

```bash
cp .env.example .env.local   # 값 채우기 (아래 "환경변수")
pnpm dev                     # 마이그레이션 후 http://localhost:4200
pnpm test                    # vitest: 서버 로직(메모리 DB) + 화면 부품(jsdom)
pnpm test:e2e                # Playwright (별도 DB 폴더를 매번 새로 만든다)
pnpm build && pnpm start     # http://localhost:4300
```

로컬 DB 는 따로 설치하지 않는다. `DATABASE_URL` 을 비우면 Node 안에서 도는 Postgres(PGlite)가 `.data/pglite` 에 저장한다.
PGlite 는 한 프로세스만 열 수 있어서, `pnpm db:migrate` 는 개발 서버를 끄고 돌린다 (`pnpm dev` 는 시작할 때 알아서 돌린다).

## 회원과 권한

| 누구       | 로그인                                  | 할 수 있는 것                                          |
| ---------- | --------------------------------------- | ------------------------------------------------------ |
| 회원       | **Google 로만** (처음이면 자동 가입)    | 승인 전: 대기 화면만. 승인 후: 캠페인·링크·API 키 보기 |
| 슈퍼어드민 | 아이디·비밀번호 (로그인 화면 아래 접힘) | 회원 승인·정지, API 키 새로 발급                       |

- 가입하면 **승인 대기**. 슈퍼어드민이 `/admin` 에서 승인해야 쓸 수 있다.
- 정지하면 그 회원의 로그인이 끊기고, 그 회원이 만든 짧은 링크도 404 가 된다.
- 슈퍼어드민 계정은 서버가 시작할 때 `SUPER_ADMIN_ID`·`SUPER_ADMIN_PASSWORD` 로 만든다(`src/instrumentation.ts`).
  내부 이메일은 `아이디@admin.invalid` 이고, 웹에서는 이 주소로 가입할 수 없다. 이미 있으면 비밀번호를 바꾸지 않는다.
- 이메일·비밀번호 가입과 회원 이메일 로그인은 서버에서 막혀 있다. 테스트만 `TEST_EMAIL_AUTH=1` 로 연다 (운영 빌드에선 무시).
- 가입 때는 사이트를 만들지 않는다. **승인하는 순간** 그 회원의 사이트·기본 채널·API 키가 생긴다.

### 팀 (회사 구글 계정으로 같이 보기)

사이트 하나를 여러 사람이 본다. 주인이 **설정 → 팀 → `@회사도메인 팀 열기`** 를 누르면, 같은 회사 구글 계정(구글 워크스페이스)으로
로그인한 사람은 **승인 없이 '보기' 팀원**으로 들어온다.

| 역할 | 할 수 있는 것                                                                                  |
| ---- | ---------------------------------------------------------------------------------------------- |
| 주인 | 전부 + 설정(사이트·채널·SDK 키·전환·정기 리포트)·팀원 역할 바꾸기·내보내기                     |
| 편집 | 캠페인 만들기·이름 바꾸기·채널 추가·보관, 링크 목적지 바꾸기·보관, 메모·그래프 메모, 공유 링크 |
| 보기 | 숫자·차트·방문 분석 보기, CSV 받기 (새로 들어온 팀원의 기본값)                                 |

- **회사 소속 확인은 구글이 한다.** 이메일 글자(`@example.com`)가 아니라, 구글이 서명해 준 로그인 토큰의 회사 도메인(`hd`) 값만 믿는다.
  개인 Gmail 은 `hd` 가 없어서 들어오지 못한다 (`src/server/team.ts`).
- **도메인은 입력하지 않는다.** 주인 자신의 회사 구글 계정 도메인으로만 열 수 있다 → 남이 우리 회사 도메인을 먼저 가로챌 수 없다.
  같은 도메인은 사이트 하나만 가질 수 있다. 주인이 개인 Gmail 이면 팀을 열 수 없다.
- 팀원 역할 바꾸기·내보내기: 설정 → 팀 목록. 내보내면 바로 로그아웃되고, 같은 계정으로 다시 로그인해도 자동으로 들어오지 않는다.
- 퇴사자는 회사 구글 계정이 지워지면 새로 로그인하지 못한다. 열려 있던 로그인은 남을 수 있으니 팀 목록에서 내보내기까지 할 것.
- 팀 자동 참여는 **보기 권한만** 준다. 회원 승인(자기 사이트·API 키)과는 별개다.
- 권한은 화면에서 버튼을 숨기는 것과 별도로 **서버 액션마다 다시 확인**한다. 새 액션을 관문 없이 추가하면
  `src/server/__tests__/actionGuards.test.ts` 가 실패한다.

## 환경변수

`.env.example` 을 `.env.local` 로 복사한다. `.env.local` 은 git 에 올라가지 않는다.

| 이름                                        | 설명                                                                                                                  |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `APP_URL`                                   | 앱 주소. 짧은 링크와 구글 로그인 돌아올 주소에 쓴다 (로컬 `http://localhost:4200`)                                    |
| `DATABASE_URL`                              | 운영 Postgres 주소. 비우면 PGlite                                                                                     |
| `BETTER_AUTH_SECRET`                        | 로그인 세션 서명 키. `openssl rand -base64 32`                                                                        |
| `CLICK_HASH_SALT`                           | 같은 사람 클릭을 묶는 해시에 섞는 값. IP 원문은 저장하지 않는다                                                       |
| `GOOGLE_CLIENT_ID` · `GOOGLE_CLIENT_SECRET` | 구글 로그인. 둘 다 있어야 버튼이 보인다                                                                               |
| `SUPER_ADMIN_ID` · `SUPER_ADMIN_PASSWORD`   | 슈퍼어드민 아이디와 첫 비밀번호. **운영에선 길고 추측 어려운 값**                                                     |
| `CRON_SECRET`                               | 정기 리포트 예약 호출 키. `openssl rand -base64 32`. 비우면 예약 발송이 꺼진다                                        |
| `RETENTION_MONTHS`                          | 방문·이벤트·클릭 보관 개월 수(1~120). 기본 14                                                                         |
| `MIGRATIONS_DIR`                            | 운영 마이그레이션 SQL 폴더. 기본 `./drizzle`(배포 묶음에 들어 있음)                                                   |
| `SMTP_URL` · `REPORT_MAIL_FROM`             | 리포트 메일(선택). SMTP 주소(`smtps://아이디:비밀번호@호스트:465`)와 보내는 주소. 둘 다 있어야 「메일」 채널이 켜진다 |
| `TEST_EMAIL_AUTH`                           | 테스트 전용. 넣지 않는다                                                                                              |

### 구글 키 만들기

1. [Google Cloud 콘솔](https://console.cloud.google.com)에서 프로젝트를 만든다.
2. API 및 서비스 → OAuth 동의 화면: 앱 이름 `Tracker`, 대상 **외부**. 테스트 상태에선 "테스트 사용자"에 넣은 계정만 로그인된다.
3. 사용자 인증 정보 → OAuth 클라이언트 ID → **웹 애플리케이션**. 승인된 리디렉션 URI = `{APP_URL}/api/auth/callback/google`
4. 받은 클라이언트 ID·보안 비밀번호를 `.env.local` 에 넣고 서버를 다시 켠다.

로컬용과 운영용 키는 따로 만든다 (운영 비밀번호가 개발 PC 에 남지 않게).

## 짧은 링크가 하는 일 (`GET /r/[code]`)

1. 코드로 링크를 찾는다. 없거나 주인이 승인 상태가 아니면 404. **보관한 링크는 계속 이동시킨다** (이미 뿌린 링크 보호).
2. 클릭을 기록한다. 카톡·페이스북 미리보기 같은 봇과 HEAD 요청은 `is_bot` 으로 따로 센다. 같은 사람이 10분 안에 다시 열면 고유 클릭에서 뺀다.
3. 목적지 + UTM 5종 + `tk_cid`(클릭 ID, SDK 가 읽음)로 302 이동. 목적지는 http·https 만 저장할 수 있다.

**요청 제한 (IP당 분당, 서버 메모리)**

| 넘은 기준 | 동작                                                        | 이유                                                                           |
| --------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------ |
| 60회      | **손님은 그대로 이동**, 그 클릭만 기록 안 함(`tk_cid` 없음) | 회사 와이파이·통신사망·카톡 인앱은 여러 사람이 IP 하나를 같이 써서 금방 넘는다 |
| 600회     | 429 (DB 도 안 읽음, `Retry-After: 60`)                      | 공격 수준 — 1GB VM 보호                                                        |

그래서 같은 곳에서 한꺼번에 많이 누르면 실제보다 클릭 수가 적게 잡힐 수 있다(이동은 된다).

## 방문·전환 수집 (`POST /api/collect`)

SDK([tracker-sdk-nemo](https://github.com/nemo0824/tracker-sdk) v2)가 보내는 요청을 받는다. 데이터 약속은 SDK 의 `src/contract.ts`(protocol v2).

- **설치**: 설정 → SDK 설치의 한 줄을 사이트 `<head>` 에 붙인다. SDK 파일은 이 서버가 `/sdk.js` 로 내려준다(`public/sdk.js`).
  갱신은 아래 「SDK 갱신」 의 `pnpm sdk:sync` 한 줄. 브라우저는 이 파일을 1시간 보관한다(`next.config.ts`).
- **받는 순서**: 요청 횟수(IP 당 분 240) → 봇이면 204 로 버림 → 크기(32KB) → 형식(zod) → API 키·주인 승인 상태 → 보낸 곳 도메인.
  설정의 **도메인**(하위 도메인 포함)에서 온 요청만 받는다. 도메인을 비워 두면 전부 거절.
- **두 번 와도 한 번**: 이벤트 ID 가 같으면 무시하고, 방문의 페이지 수·체류 시간은 새로 들어간 이벤트만큼만 더한다.
- **개인정보**: 경로는 UTM·`tk_cid` 외 쿼리를 지우고 저장, `identify` 의 계정 ID 가 이메일·전화번호 모양이면 저장하지 않는다.
- **방문**: 짧은 링크의 `tk_cid` 로 들어온 방문만 그 링크의 방문으로 센다(같은 사이트 링크만).
  `tk_cid` 가 64자를 넘으면(우리 값은 36자) 그 값만 버리고 방문은 그대로 받는다.
- **전환**: 설정 → 전환에 등록한 이벤트 이름(`tracker.track('문의')`)이 있었던 방문. 저장하지 않고 읽을 때 계산하므로 목록을 바꾸면 지난 숫자도 새 기준이 된다.
- **설치 확인**: 설정 화면에 마지막 수신 시각·최근 24시간 방문. 한 번도 받은 적 없으면 화면의 방문·전환은 `—`(0 과 구분).

### SDK 갱신 (`pnpm sdk:sync`)

tracker-sdk 를 고친 뒤 이 앱 폴더에서:

```sh
TRACKER_SDK_DIR=<tracker-sdk 저장소 경로> pnpm sdk:sync      # SDK 빌드 → public/sdk.js 와 sdkContract.ts 로 복사
pnpm sdk:sync --sdk <경로> --no-build                         # 이미 빌드된 dist 만 복사
```

- SDK 의 `src/contract.ts` 에서 `SDK_VERSION` · `PROTOCOL_VERSION` 을 읽고, **서버 `src/server/collect/rules.ts` 의 `PROTOCOL_VERSION` 과 다르면 멈춘다.**
  프로토콜을 올린 SDK 는 서버 수집 검증(zod 스키마)을 먼저 새 contract 에 맞춘 뒤 가져온다.
- 첫 줄 머리말에 `버전 (커밋) protocol N` 을 적는다. SDK 에 커밋 안 한 변경이 있으면 커밋 뒤에 `-dirty`.
- 테스트(`src/server/collect/__tests__/sdkBundle.test.ts`)가 머리말이 있는지, 프로토콜이 서버와 같은지, 버전 문자열이 실제 코드에 있는지, `-dirty` 가 아닌지 검사한다
  → 손으로 덮어썼거나 프로토콜이 어긋나면 CI 가 깨진다.
- SDK 의 `contract.ts` 도 `src/server/collect/sdkContract.ts` 로 복사한다(직접 고치지 않는다). `sdkContract.test.ts` 가 이 형식과 서버 검증(zod)을 **타입으로** 비교해,
  필드가 한쪽에만 있거나 값 종류가 다르면 `pnpm typecheck` 가 깨진다. 프로토콜 번호를 안 올린 변경도 여기서 걸린다.
- 배포 뒤 방문자 브라우저에는 옛 파일이 최대 1시간 남는다. 그래서 프로토콜을 올릴 때는 서버가 옛 프로토콜도 1시간은 받게 하거나, 그동안의 수집이 400 으로 빠지는 것을 감안한다.

| 실패 문구                       | 할 일                                                                  |
| ------------------------------- | ---------------------------------------------------------------------- |
| SDK 저장소 위치를 알려 주세요   | `TRACKER_SDK_DIR` 또는 `--sdk` 로 경로를 준다                          |
| 프로토콜이 다릅니다             | 서버 `rules.ts` 의 스키마·`PROTOCOL_VERSION` 을 SDK contract 에 맞춘다 |
| 빌드 결과에 버전 … 이 없습니다  | 오래된 `dist` 다. `--no-build` 를 빼고 다시                            |
| `sdkContract.test.ts` 타입 오류 | 오류에 나온 필드를 서버 `rules.ts` 의 스키마에 맞춘다                  |

## 방문 분석 (`/analytics`)

사이트 전체의 방문을 7·30·90일로 본다. 날짜는 한국 시간.

- **방문자**: 신규(처음 본 날이 기간 안) · 재방문(기간 전에도 방문이 있음). **지금 보는 사람** = 최근 5분 안에 활동.
- **참여**: 10초 이상 머물렀거나, 2페이지 이상 봤거나, 전환이 있던 방문. 나머지는 이탈.
- **표**: 유입(출처/매체) · 캠페인 · 첫 페이지 · 페이지 · 앱 안 브라우저 · 기기 · 브라우저 · OS, 각 상위 10개.
  나라는 CDN 이 `cf-ipcountry` 같은 헤더를 붙여 줄 때만 있다(지금 VM 직접 연결에선 비어서 표를 숨김).
- **로그인 사용자**: 방문자 카드의 작은 글씨. 사이트가 `identify(회원ID)` 를 부른 계정 중 기간 안에 방문한 수.
- **값이 있을 때만 나오는 표**: 언어(브라우저 언어 앞부분, 예 `ko-KR` → 한국어) · 광고 소재(`utm_content`) · 검색어(`utm_term`).

### 전환 경로 (처음 유입 vs 마지막 유입)

같은 전환을 두 기준으로 나란히 센다. 전환은 **방문 단위**(한 방문에서 문의를 두 번 눌러도 1건).

| 기준        | 뜻                                                                                                    |
| ----------- | ----------------------------------------------------------------------------------------------------- |
| 마지막 유입 | 전환한 그 방문이 들어온 곳 (위 「유입」 표와 같은 규칙)                                               |
| 처음 유입   | 그 사람이 **맨 처음** 들어온 곳. SDK 가 첫 방문의 출처를 브라우저에 기억해 뒀다가 보낸 값(firstTouch) |

예: 7일 전 유튜브 영상을 보고 왔다가 오늘 구글 검색으로 다시 와서 문의 → 마지막 = `www.google.com / referral`, 처음 = `youtube / video`.
카드 위 문장의 "처음엔 다른 경로로 왔던 사람"이 이런 전환 수다. 이 숫자가 크면 마지막 유입만 보는 「유입」 표가 첫 접점 채널을 과소평가하고 있다는 뜻.

**전환까지 걸린 시간**: 처음 온 때(SDK 가 기억한 첫 유입 시각과 서버가 처음 본 시각 중 이른 쪽) → 전환한 방문의 시작. 당일 · 1~7일 · 8~30일 · 31일 이상.

한계: 사용자가 브라우저 저장소를 지우거나 다른 기기로 오면 "처음"이 새로 시작된다(로그인 연결은 아직 처음 유입에 반영하지 않음).

GA4 와 숫자를 맞춰 보는 절차·정의 대조표는 [docs/ga4-comparison.md](docs/ga4-comparison.md) (실제 비교는 배포 뒤 1주).

### 이벤트

사이트가 `track('이름', {속성})` 으로 보낸 것을 이름별로 횟수·사람 수. 설정에서 전환으로 지정한 이름에는 「전환」 표시.
이름 아래 작은 글씨는 그 이벤트에서 자주 나온 속성값 상위 3개(`plan=pro (12)` = plan 속성이 pro 인 게 12번). 이름은 상위 15개까지.

### 페이지별 읽은 정도

SDK 는 페이지를 떠나거나 탭을 숨길 때마다 "지난번 보낸 뒤로 화면이 보인 시간 · 가장 많이 내린 스크롤 위치(%)"를 보낸다. 그래서 한 페이지에서 여러 번 올 수 있다.

- 방문 1번 + 페이지 1개마다: 시간은 **더하고**, 스크롤은 **최댓값**
- 그다음 페이지별로 평균 → 「평균 시간」 「스크롤」
- 「방문」 칸은 그 페이지에서 시간 기록이 온 방문 수(바로 닫혀 기록이 안 온 방문은 빠짐). 주소의 `?` 뒤는 떼고 묶는다.

## 보관 기간 (기본 14개월)

원본 기록(방문·이벤트·클릭)은 14개월만 둔다(GA4 최대 보관과 같게). `RETENTION_MONTHS` 로 바꾼다.

- 매일 04:30 KST(백업 04:00 뒤) `POST /api/cron/retention` 이 지난 기록을 2,000줄씩 나눠 지운다(1GB VM 에서 표를 오래 잠그지 않게).
- 지운 뒤 방문이 하나도 안 남은 방문자와 그 로그인 연결도 지운다 → 14개월 넘게 안 온 사람이 다시 오면 **신규**로 센다.
- 사이트·캠페인·링크·그래프 메모·공유 설정은 지우지 않는다. 캠페인의 누적 클릭·방문은 **보관 기간 안의 기록** 기준이 된다.
- 만료된 로그인 세션·인증 토큰도 같이 치운다.
- 손으로 돌리기: `sudo systemctl start tracker-retention` → 결과(지운 줄 수)는 `journalctl -u tracker-retention`.

## 캠페인 수정 (이름 · 채널 추가 · 보관)

캠페인 상세 머리의 버튼 3개 (편집 이상, 보기 팀원에겐 안 보임).

- **이름 바꾸기**: 화면 이름만 바뀐다. `utm_campaign`(slug)은 처음 값 그대로 → 이미 뿌린 링크·GA4 집계가 갈라지지 않는다.
- **채널 추가**: 아직 링크가 없는 채널만 고를 수 있다(같은 source·medium 이면 「있음」). 새 링크의 `utm_campaign` 은 기존 링크와 같다. 목적지는 기존 링크 목적지로 채워진다.
- **보관 / 꺼내기**: 지우지 않고 목록에서 숨긴다. 보관한 캠페인의 링크도 **계속 이동하고 클릭도 계속 쌓인다**.
  목록의 「보관함 보기」(`/campaigns?archived=1`)에서 「보관됨」 표시와 함께 보이고, 개요의 「활성 링크」에서는 빠진다. 캠페인 목록 CSV 에는 「상태」 칸(진행·보관)으로 함께 나온다.
- 진짜 삭제는 없다(이미 뿌린 링크가 끊기지 않게).

## 캠페인 공유·메모·CSV

- **공유 링크**: 캠페인 상세 → 공유. 로그인 없이 보는 읽기 전용 주소(`/share/{32자}`). 숫자·차트·채널 표·그래프 메모만 보이고
  짧은 주소·목적지·API 키·회원 정보는 없다. 새 주소로 바꾸면 이전 주소는 끊기고, 주인이 정지되면 열리지 않는다.
  검색 노출 막음(`noindex`)·리퍼러 안 보냄(`no-referrer`).
- **그래프 메모**: 날짜에 한 줄(최대 60자, 캠페인당 50개). 날짜별 클릭 차트에 점선으로 보인다.
- **CSV**: 캠페인 목록(`/api/export/campaigns`)·캠페인 링크 표(`/api/export/campaigns/{id}`). 엑셀용 BOM,
  `=`·`+`·`-`·`@` 로 시작하는 칸은 앞에 `'` 를 붙여 수식으로 실행되지 않게 한다.

## 정기 리포트 (매일 · 매주 · 매월)

설정 → 정기 리포트의 **보내는 주기**에서 고른다(기본 매주). 보내는 시각은 오전 9시(한국) 고정.

| 주기 | 보내는 날 | 담는 기간          |
| ---- | --------- | ------------------ |
| 매일 | 날마다    | 어제 하루          |
| 매주 | 월요일    | 지난 7일(어제까지) |
| 매월 | 1일       | 지난달 1일~말일    |

- **처음 저장하면 다음 주기 첫날부터** 보낸다(수요일에 매주를 고르면 다음 월요일). 바로 보려면 「지금 시험 발송」 — 고른 주기의 기간으로 보낸다.
- 서버가 꺼져 그날을 놓쳤으면 같은 주기 안의 다음 실행에서 따라잡는다. 같은 주기에 두 번은 보내지 않는다(`src/server/report/period.ts`).
- 주기를 바꿔도 마지막 발송 시각은 그대로라, 바꾼 주기에서 "이번 주기에 이미 보냈나" 로 판단한다.

회원마다 설정 → 정기 리포트에서 **자기 Slack 웹훅** 또는 **자기 텔레그램 봇 토큰 + 채팅 ID** 를 넣거나, **메일**(입력 없음 — 로그인 구글 메일로)을 고른다.
Slack·텔레그램은 서버 공용 키가 없고, 메일만 서버의 SMTP 설정 하나를 같이 쓴다.

- 내용: 고른 주기의 기간(위 표, 한국 날짜) 클릭·방문·전환 + 캠페인 상위 5개 + 관리 화면 주소(로그인 필요).
- **채널을 여럿이 볼 때**: 캠페인 화면 → 공유로 링크를 만들어 둔 캠페인은 리포트의 「로그인 없이 보기」 칸에 `• 캠페인: <앱>/share/<토큰>` 으로 실린다.
  **그 기간 숫자가 0이어도 항상** 싣는다(동료가 들어가 볼 길이 늘 있게). 맨 아래 관리 화면 주소는 주인용(로그인 필요).
  리포트가 공유 링크를 새로 만들지는 않는다(무엇을 밖에 보일지는 주인이 정함). 끊으면 다음 리포트부터 빠지고, 이미 보낸 메시지의 주소는 404 가 된다.
- 보내는 곳은 고정: Slack 은 `https://hooks.slack.com/services/…` 형식만, 텔레그램은 `api.telegram.org` 만(다른 주소로 요청을 보내게 하지 못함).
  실패하면 상태 코드만 화면에 보이고 상대 응답 본문은 옮기지 않는다. 시험 발송은 회원당 분 3회.
- **예약 발송**: `POST /api/cron/weekly-report` 에 `Authorization: Bearer $CRON_SECRET`. 주기상 오늘 보낼 사이트만 보내고,
  성공한 사이트만 발송 시각을 남긴다(실패하면 다음 호출에서 다시 시도). VM 에선 `tracker-weekly-report.timer` 가 **매일** 09:00 KST 에 `deploy/run-cron.sh weekly-report` 로 부른다(키는 명령줄이 아니라 표준입력으로 넘김).
  이름의 `weekly` 는 처음 만들 때 것 그대로다(VM 유닛·경로를 옮기지 않으려고). 타이머 파일은 배포(`deploy.sh`) 때 다시 설치되고 `daemon-reload` 된다.

  ```sh
  curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:3000/api/cron/weekly-report
  ```

### Slack 연결하기 (웹훅 주소 만들기)

설정 화면 → 정기 리포트 → Slack 아래 **「Slack 웹훅 주소 만드는 법」** 에 같은 순서와 앱 설정 복사 버튼이 있다(연결 전엔 펼쳐져 있음).

1. <https://api.slack.com/apps> → **Create New App** → **From a manifest** → 받을 워크스페이스를 고른다.
2. 입력칸을 비우고 아래를 붙여 넣는다(YAML) → **Next** → **Create**. 원본은 `src/lib/slackManifest.ts`.
   ```yaml
   display_information:
     name: Tracker 리포트
   features:
     bot_user:
       display_name: Tracker 리포트
       always_online: false
   oauth_config:
     scopes:
       bot:
         - incoming-webhook
   ```
   - `bots`(복수)로 쓰면 "invalid additional property", `features.bot_user` 가 없으면 "oauth requires bot_user" 로 거절된다(26.12.18 실제로 걸림, 테스트로 막아 둠).
3. 왼쪽 **Incoming Webhooks** → 스위치 **On** → 맨 아래 **Add New Webhook** → 채널을 고르고 **Allow**.
   메뉴가 안 보이면 `https://api.slack.com/apps/<앱 ID>/incoming-webhooks` 로 바로 간다(앱 ID 는 Basic Information → App ID, `A0…`).
4. 생긴 `https://hooks.slack.com/services/T…/B…/…` 의 **Copy** → tracker 설정 → 정기 리포트 → **Slack** → 붙여 넣고 **저장** → **지금 시험 발송**.

- 비공개 채널이 목록에 없으면 그 채널에 먼저 들어간 뒤 다시 고른다.
- 워크스페이스에서 앱 설치가 관리자 승인제면 3번에서 승인 요청이 간다(관리자가 허락해야 주소가 생김).
- 이 주소만 있으면 누구나 그 채널에 글을 쓸 수 있다. 남에게 보여 주지 말고, 새어 나갔으면 같은 화면에서 지우고 새로 만든 뒤 tracker 에 다시 저장한다.

### 텔레그램 연결하기 (봇 토큰 + 채팅 ID)

설정 화면 → 정기 리포트 → 텔레그램 아래 **「텔레그램 봇 토큰·채팅 ID 만드는 법」** 에 같은 순서가 있다.

1. 텔레그램에서 **@BotFather** 를 열고 `/newbot` → 봇 이름 → 사용자 이름(`…bot` 으로 끝남)을 정한다.
   받은 `123456789:AA…` 가 **봇 토큰**.
2. 리포트를 받을 곳에 봇을 들인다.
   - **나 혼자 받기**: 만든 봇과의 대화를 열고 **시작**(`/start`)을 누른다. 봇은 먼저 말을 건 사람에게만 보낼 수 있다.
   - **그룹**: 그룹에 봇을 초대하고 그룹에 아무 메시지나 하나 쓴다.
   - **채널**: 채널 관리자에 봇을 추가한다(글 쓰기 권한).
3. **채팅 ID** 찾기: 브라우저에서 `https://api.telegram.org/bot<봇 토큰>/getUpdates` 를 열고 `"chat":{"id":…}` 의 숫자를 본다.
   - 나 혼자 = 양수(예: `5012345678`), 그룹 = 음수(예: `-4012345678`), 슈퍼그룹·채널 = `-100` 으로 시작.
   - 공개 채널은 숫자 대신 `@채널이름` 도 된다.
   - 결과가 `"result":[]` 로 비어 있으면 2번의 메시지를 다시 보내고 새로고침.
4. tracker 설정 → 정기 리포트 → **텔레그램** → 봇 토큰·채팅 ID 넣고 **저장** → **지금 시험 발송**.

- 봇 토큰이 새어 나갔으면 @BotFather 에서 `/revoke` 로 새 토큰을 받아 다시 저장한다.

### 메일로 받기 (서버 관리자가 SMTP 를 한 번 연결)

회원은 「메일」 을 고르고 저장만 하면 된다. 받는 주소는 **저장하지 않고 보낼 때마다 그 회원의 로그인 메일**을 읽는다.
슈퍼어드민 계정(`…@admin.invalid`)처럼 받을 수 없는 주소면 메일을 고를 수 없다.

서버 관리자 할 일 (메일 서비스는 아무거나 — Resend·Brevo·Amazon SES·구글 워크스페이스 등 SMTP 를 주는 곳):

1. 서비스 가입 → **보내는 도메인 인증**(DNS 에 SPF·DKIM 레코드 추가. 안 하면 스팸함으로 간다)
2. SMTP 계정(아이디·비밀번호 또는 API 키)을 받는다
3. 운영 `/etc/tracker/tracker.env` (로컬은 `.env.local`) 에
   ```sh
   SMTP_URL=smtps://<아이디>:<비밀번호>@<SMTP 호스트>:465
   REPORT_MAIL_FROM=Tracker <report@인증한-도메인>
   ```
   비밀번호에 `@ : /` 가 있으면 URL 인코딩(`@` → `%40`)한다. → `sudo systemctl restart tracker`
4. 설정 → 정기 리포트 → 메일 → 저장 → 지금 시험 발송

메일은 리포트 첫 줄이 제목, 나머지가 본문(글자만). SMTP 가 20초 안에 답하지 않으면 실패로 끝낸다.

### 시험 발송이 실패할 때

| 화면의 `HTTP` 숫자 | 흔한 원인                                                                     |
| ------------------ | ----------------------------------------------------------------------------- |
| Slack 403·404·410  | 웹훅을 지웠거나 앱이 채널에서 빠짐 → 웹훅을 새로 만든다                       |
| 텔레그램 401       | 봇 토큰이 틀렸거나 `/revoke` 로 바뀜                                          |
| 텔레그램 400       | 채팅 ID 가 틀림 (그룹은 `-` 가 붙는지 확인)                                   |
| 텔레그램 403       | 봇이 그 대화에 없음 — 혼자 받기는 `/start` 를 안 눌렀거나, 그룹·채널에서 빠짐 |

메일 실패 문구:

| 화면 문구                              | 할 일                                                                                  |
| -------------------------------------- | -------------------------------------------------------------------------------------- |
| 서버에 메일 발송 설정(SMTP)이 없습니다 | 관리자가 `SMTP_URL` · `REPORT_MAIL_FROM` 을 넣고 재시작                                |
| 받을 수 있는 메일 주소가 없습니다      | 관리자 아이디 계정이다. 구글 계정으로 로그인해서 설정                                  |
| 메일을 보내지 못했습니다               | SMTP 계정·호스트·포트(465=smtps, 587=smtp) 확인. 자세한 오류는 `journalctl -u tracker` |
| 받았는데 스팸함                        | 보내는 도메인의 SPF·DKIM 인증, `REPORT_MAIL_FROM` 이 인증한 도메인인지                 |

## 배포·운영 (오라클 VM, Docker 없음)

```
인터넷 ─443─> Caddy (HTTPS 자동) ─> Next standalone 서버 (127.0.0.1:3000, systemd: tracker)
                                        └─> Postgres (127.0.0.1:5432)
systemd 타이머: 정기 리포트(매일 09:00 KST, 사이트별 주기는 앱이 판단) · DB 백업(매일 04:00 KST) · 보관 기간 정리(매일 04:30 KST) · 장애 확인(5분마다)
```

- 메모리 1GB VM 기준 실측(로컬): 앱 약 210MB, Postgres 약 45MB. 스왑 2GB 를 안전장치로 둔다.
- 빌드는 VM 에서 하지 않는다. GitHub Actions(Linux x86)에서 빌드한 묶음만 올린다.
- 마이그레이션은 서버가 시작할 때 자동으로 적용한다(`src/db/migrate.ts`, `DATABASE_URL` 이 있을 때만). 실패하면 서버가 뜨지 않는다.

### 처음 한 번 (VM 준비)

1. 도메인을 정한다. **짧은 링크·QR·구글 리디렉션 주소에 박히므로 나중에 바꾸면 이미 뿌린 링크가 깨진다.**
2. 이 폴더의 `deploy/` 를 VM 에 올리고 준비 스크립트를 돌린다.
   ```sh
   scp -r deploy ubuntu@<VM IP>:/tmp/deploy
   ssh ubuntu@<VM IP> 'sudo /tmp/deploy/setup-vm.sh <도메인>'
   ```
   스왑·Node 22·Postgres·Caddy·rclone 설치, `tracker` 사용자, DB·비밀 키 무작위 생성(`/etc/tracker/tracker.env`, 화면에 안 찍음),
   systemd 등록, iptables 80·443 열기를 한다. 다시 돌려도 이미 된 것은 건너뛰고, 있는 `.env` 는 건드리지 않는다.
3. 사람이 할 것 (스크립트가 끝에 다시 알려 준다)
   - 오라클 콘솔 → 네트워킹 → VCN → 보안 목록에 **TCP 80·443 수신 허용** (VM 안 iptables 와 별개로 둘 다 열어야 한다)
   - DNS: 도메인의 A 레코드 → VM 공인 IP
   - `sudo -e /etc/tracker/tracker.env` 로 `GOOGLE_CLIENT_ID/SECRET`(**운영용 키 새로**, 리디렉션 URI `https://<도메인>/api/auth/callback/google`),
     `SUPER_ADMIN_ID` · `SUPER_ADMIN_PASSWORD`(**길고 추측 어려운 값, 로컬 값 재사용 금지**) 채우기
     또는 맥에서 `SSH_KEY=<키> scripts/set-prod-secrets.sh ubuntu@<IP>`: 값을 화면에 안 보이게 입력받아 넣고 재시작·상태 확인까지 한다.
     입력 칸 대신 파일로: `.env.prod-input` 에 `KEY=값` 으로 적고 `SECRETS_FILE=.env.prod-input` 을 앞에 붙이면 읽은 뒤 그 파일을 지운다
     (공백·따옴표·역슬래시·$·백틱은 systemd 가 다르게 읽어서 거절)
   - 백업을 서버 밖으로 (아래 「서버 밖 백업」)
   - 장애 알림 받을 곳: `sudo -e /etc/tracker/alert.env` (아래 「장애 알림」)

비밀값 파일은 넷으로 나눠 필요한 프로세스만 읽는다: `tracker.env`(앱·리포트, 640 root:tracker) · `caddy.env`(도메인만) · `backup.env`(백업 대상만) · `alert.env`(관리자 알림 채널, 600 root).

### CI/CD (GitHub Actions)

| 워크플로                      | 언제                                                   | 하는 일                                                                                              |
| ----------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `CI` (`ci.yml`)               | main 푸시, 모든 PR                                     | 서식 · lint · typecheck · vitest · 빌드·묶음 · Playwright E2E                                        |
| `tracker 배포` (`deploy.yml`) | **main 푸시 후 CI 가 통과하면 자동**, 또는 손으로 실행 | CI 가 검사한 그 커밋을 Linux x86 빌드·묶음 → SSH 로 VM 에 `deploy.sh` → 공개 주소 `/api/health` 확인 |

처음 한 번 (저장소 주인이 직접)

1. **패키지 읽기 권한**: 디자인시스템 패키지는 비공개라 이 저장소의 Actions 가 받을 수 있게 허락해야 한다.
   github.com → 프로필 → Packages → `ui` · `tokens` · `hooks` · `eslint-config` · `eslint-plugin` **각각** →
   Package settings → **Manage Actions access** → Add Repository → `tracker` (Role: **Read**).
   `eslint-plugin` · `tokens` 는 직접 쓰지 않아도 다른 패키지가 끌어오므로 빠지면 안 된다.
2. **배포용 Secrets**(배포를 돌릴 때만): Settings → Secrets and variables → Actions 에 아래 「배포」 의 3개.

| 증상                                                        | 원인 · 대처                                                                       |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------- |
| CI 의 「의존성 설치」 가 `403`/`404` (`npm.pkg.github.com`) | 위 1번이 빠진 패키지가 있다. 오류에 나온 패키지 이름의 Manage Actions access 확인 |
| `tracker 배포` 가 「SSH 준비」 에서 멈춤                    | Secrets 에 `TRACKER_SSH_KEY` 가 없다                                              |
| `Host key verification failed`                              | `TRACKER_SSH_KNOWN_HOSTS` 가 비었거나 VM 을 다시 만들어 키가 바뀌었다             |

### 배포

- **자동(평소)**: main 에 푸시하면 끝. `CI` 가 서식·lint·typecheck·테스트·빌드·E2E 를 모두 통과하면 `tracker 배포` 가 이어서 돈다(보통 푸시 후 10분 안팎).
  - CI 가 실패하거나, 더 새 푸시로 취소되면 배포하지 않는다. PR 은 배포하지 않는다.
  - 배포되는 것은 **CI 가 검사한 바로 그 커밋**(`workflow_run.head_sha`)이다.
  - 진행·결과: 저장소 Actions → `tracker 배포` (요약에 커밋·계기가 남는다). 실패하면 GitHub 가 메일로 알린다.
- **손으로**: Actions → `tracker 배포` → Run workflow. `ref` 를 비우면 main, **예전 커밋 해시를 넣으면 그 버전으로 되돌리기**(이때는 lint·typecheck·테스트를 한 번 더 돈다).
  터미널: `gh workflow run deploy.yml -R nemo0824/tracker -f ref=<커밋>`
- **E2E 가 한 번 우연히 실패해서 배포가 안 됐으면**: 고칠 게 없을 때는 Actions → `tracker 배포` → Run workflow(ref 비움)로 main 을 배포한다(검사를 한 번 더 돈다).
- **예전 커밋으로 되돌릴 때 주의**: 앱뿐 아니라 그 커밋의 `deploy/` 스크립트·systemd 타이머도 다시 깔린다(예: 주기 선택 `dd46f93` 이전으로 가면 리포트 타이머가 월요일만으로 돌아감). DB 마이그레이션은 되돌리지 않는다 — 지금까지는 컬럼 추가뿐이라 옛 앱도 그대로 돈다.
- 배포를 잠시 멈추고 싶으면: Actions → `tracker 배포` → ⋯ → **Disable workflow** (CI 는 계속 돈다).
- **GitHub Actions 준비**:
  저장소 Secrets 에 `TRACKER_SSH_TARGET`(예: `ubuntu@1.2.3.4`) · `TRACKER_SSH_KEY`(배포 전용 키) · `TRACKER_SSH_KNOWN_HOSTS`(`ssh-keyscan -t ed25519 <IP>`) 를 넣는다.
- **직접**: Linux x86 에서 `pnpm build && scripts/package-standalone.sh` 후
  `SSH_KEY=<키> deploy/deploy.sh ubuntu@<IP>`. 맥에서 만든 묶음은 맥 전용 바이너리가 들어 있어 거절한다.

`deploy.sh` 가 하는 일: 묶음을 `/opt/tracker/releases/<UTC 시각>` 에 풀고 `current` 링크를 바꾼 뒤 재시작 →
30초 안에 `/api/health`(앱 + DB `select 1`)가 200 이 아니면 **이전 릴리스로 자동 되돌리고**(응답 확인까지) 실패한 릴리스는 지운다. 릴리스는 최근 3개만 남긴다(지금 쓰는 것은 항상 남김).

### 장애 알림 (`tracker-health.timer`, 5분마다)

`deploy/health-check.sh` 가 다섯 가지를 보고, **상태가 바뀔 때만** 관리자 한 명에게 알린다. 같은 장애가 계속돼도 5분마다 울리지 않는다.

| 검사         | 장애 조건                                                                          | 알림 문구 예                                     |
| ------------ | ---------------------------------------------------------------------------------- | ------------------------------------------------ |
| 앱           | `GET /api/health` 연결 안 됨                                                       | 🚨 장애: 앱이 응답하지 않습니다                  |
| DB           | `/api/health` 가 503 (DB `select 1` 실패, 5초 제한)                                | 🚨 장애: DB 에 연결하지 못합니다                 |
| 디스크       | `/` 사용률 ≥ `DISK_ALERT_PERCENT`(기본 90)                                         | 🚨 장애: 디스크 93% 사용                         |
| 백업         | 최근 백업 파일이 `BACKUP_MAX_AGE_HOURS`(기본 26)시간보다 오래됨                    | 🚨 장애: 마지막 백업이 30시간 전입니다           |
| 서버 밖 백업 | `BACKUP_REMOTE` 가 있는데 마지막 밖 복사 성공(`.remote-ok`)이 같은 기준보다 오래됨 | 🚨 장애: 서버 밖 백업이 30시간 전이 마지막입니다 |

- 고쳐지면 다음 회차에 `✅ 복구: …` 가 간다. 알림 보내기가 실패하면 상태를 저장하지 않아 5분 뒤 다시 보낸다.
- 설치 직후 아직 백업이 없을 때는 처음 확인한 뒤 26시간이 지나야 「백업 없음」 장애가 된다.
- 받을 곳: `/etc/tracker/alert.env` 에 `ALERT_SLACK_WEBHOOK_URL` 또는 `ALERT_TELEGRAM_BOT_TOKEN` + `ALERT_TELEGRAM_CHAT_ID`(만드는 법은 「정기 리포트」 의 Slack·텔레그램 절과 같다).
  둘 다 비면 알림 없이 `journalctl -u tracker-health` 에만 남는다. 회원 리포트 채널과는 별개(관리자용).
- 주소·토큰은 명령줄이 아니라 표준입력으로 curl 에 넘긴다(`ps` 에 안 보임). 상태 파일은 `/var/lib/tracker-health/`.
- `/api/health` 는 로그인 없이 열려 있지만 `{ok, db}` 만 돌려주고 오류 내용은 내보내지 않는다.

### 서버 밖 백업 (구글 드라이브, rclone)

VM 이 고장 나거나 클라우드 계정이 정지돼도 데이터가 남게, 매일 04:00 백업을 다른 회사 저장소에도 복사한다.
서버 안 7일 · 서버 밖 30일 보관. 복사가 실패하면 「장애 알림」이 울린다.

1. VM 에서 `sudo -u postgres rclone config` → `n`(새로) → 이름 `gdrive` → 저장소 `drive` → client_id·secret 은 비움 → scope `drive.file`
   (rclone 이 만든 파일만 보고 드라이브의 다른 파일은 못 본다) → 「Use web browser」 에 `n`
   → 화면에 `rclone authorize "drive" "…"` 명령이 나온다
2. 맥에서 그 명령을 그대로 실행(맥에도 `brew install rclone`) → 브라우저에서 **본인 구글 계정**으로 허용
   → 맥 터미널에 나온 토큰을 VM 화면에 붙여 넣기 (토큰은 채팅·저장소에 붙이지 말 것)
3. `sudo -e /etc/tracker/backup.env` → `BACKUP_REMOTE=gdrive:tracker-backup`
4. `sudo systemctl start tracker-backup && sudo -u postgres rclone ls gdrive:tracker-backup` → 파일이 보이면 끝

되살리기: `sudo -u postgres rclone copy gdrive:tracker-backup/<파일> /var/backups/tracker/` → 아래 「백업 되살리기」.

### 운영 명령

| 하려는 것               | 명령                                                                                                                                     |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 로그 보기               | `journalctl -u tracker -f` · Caddy 접속 로그 `/var/log/caddy/tracker.log`                                                                |
| 손으로 되돌리기         | `ls /opt/tracker/releases` → `sudo ln -sfn /opt/tracker/releases/<이전> /opt/tracker/current && sudo systemctl restart tracker`          |
| 타이머 확인             | `systemctl list-timers 'tracker-*'`                                                                                                      |
| 상태 보기               | `curl -s localhost:3000/api/health` · 장애 확인 지금 돌리기 `sudo systemctl start tracker-health` (결과 `journalctl -u tracker-health`)  |
| 알림 시험               | `sudo systemctl stop tracker` → `sudo systemctl start tracker-health`(장애 알림) → `sudo systemctl start tracker` → 다시 실행(복구 알림) |
| 리포트 지금 보내기      | `sudo systemctl start tracker-weekly-report` (주기상 오늘 보낼 사이트만, 이번 주기에 보낸 곳은 건너뜀)                                   |
| 오래된 기록 지금 지우기 | `sudo systemctl start tracker-retention` (결과는 `journalctl -u tracker-retention`)                                                      |
| 백업 지금 하기          | `sudo systemctl start tracker-backup` → `/var/backups/tracker/tracker-<시각>.dump` (7일 보관, `BACKUP_REMOTE` 가 있으면 밖에도 30일)     |
| 백업 되살리기           | `sudo systemctl stop tracker && sudo -u postgres pg_restore --clean --if-exists -d tracker <파일> && sudo systemctl start tracker`       |
| env 바꾼 뒤             | `sudo systemctl restart tracker` (Caddy 도메인은 `sudo systemctl restart caddy`)                                                         |

### 배포 전 로컬 확인 (실제 Postgres 로)

```sh
docker run -d --rm --name tracker-pg -e POSTGRES_USER=tracker -e POSTGRES_PASSWORD=local -e POSTGRES_DB=tracker -p 55432:5432 postgres:16-alpine
E2E_DATABASE_URL=postgres://tracker:local@localhost:55432/tracker pnpm test:e2e   # 빈 DB 로. 마이그레이션은 서버 시작 때 자동
```

## 테스트

세 겹으로 나뉜다. `pnpm test` 가 앞의 둘을, `pnpm test:e2e` 가 마지막을 돈다.

| 겹        | 위치                                     | 무엇을 보나                                                                                   |
| --------- | ---------------------------------------- | --------------------------------------------------------------------------------------------- |
| 서버 로직 | `src/server/**/__tests__/*.test.ts`      | 클릭 판정·수집·집계·권한 검사. DB 는 테스트마다 메모리 PGlite(`src/test/db.ts`)               |
| 화면 부품 | `src/components/**/__tests__/*.test.tsx` | 버튼을 누르면 서버에 무엇을 보내는지, 권한에 따라 무엇이 숨는지, 거절·실패 때 무엇이 보이는지 |
| E2E       | `e2e/*.spec.ts`                          | 실제 서버 + 브라우저로 가입 → 승인 → 링크 → 클릭, 캠페인 수정, 설정 저장, 접근 제한           |

**화면 부품 테스트를 새로 쓸 때**

- 파일 맨 위에 `/** @vitest-environment jsdom */` 를 적는다. 안 적으면 node 환경이라 화면을 그릴 수 없다.
- `render` 대신 `renderWithApp`(`src/test/render.tsx`)으로 그린다. 실제 앱처럼 토스트·모달·툴팁 공급자로 감싸고, 사람처럼 누르고 치는 `user` 를 같이 준다.
- `@/server/actions` 는 `vi.mock` 으로 바꿔 끼운다. 진짜를 불러오면 DB 연결까지 딸려 온다. 부품이 불러오는 액션은 빠짐없이 넣어야 한다(하나라도 빠지면 그 이름이 없다는 오류).
- `next/navigation`(`useRouter`)도 `vi.mock` 으로 바꾼다. `next/link` 는 주소만 확인하면 되므로 `<a>` 로 바꾼다.
- 버튼·입력칸은 화면에 보이는 이름으로 찾는다(`getByRole('button', {name: '보관'})`). 한 화면에 같은 이름이 둘이면 그 폼 안에서 찾는다(`within(form)`).
- 모달은 화면 밖 전역 목록에 들어 있다. `src/test/setup.ts` 가 테스트마다 비운다 — 안 비우면 앞 테스트의 모달이 다음 화면을 가려 버튼을 못 찾는다.

**자주 걸리는 것**

| 증상                                             | 원인과 대처                                                                                               |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `document is not defined`                        | 파일 맨 위 `@vitest-environment jsdom` 이 빠졌다                                                          |
| `Found multiple elements with the role "button"` | 같은 이름의 버튼이 둘(예: 설정 화면의 「저장」). `within(폼)` 으로 좁힌다                                 |
| 디자인시스템 파일에서 `Unexpected token`·`.tsx`  | `vitest.config.ts` 의 `server.deps.inline` 에서 `@nemo0824/` 가 빠졌다(패키지가 TS 소스 그대로 배포된다)  |
| E2E 가 `EADDRINUSE` 또는 엉뚱한 화면으로 시작    | 4310 을 다른 개발 서버가 쓰는 중. `E2E_PORT=4319 pnpm test:e2e`                                           |
| E2E 에서 `/admin` 응답 코드가 404 가 아니라 200  | 화면을 흘려보내기 시작한 뒤라 코드는 200 이고 내용만 「페이지를 찾을 수 없습니다」. 코드 말고 내용을 본다 |

화면 폭은 E2E 가 폰 기준(390)으로 한 번 본다(`e2e/mobile.spec.ts`): 주요 화면이 옆으로 밀리지 않는지, 캠페인 상세의 버튼이 화면 안에서 접히는지. 표는 자기 상자 안에서 옆으로 밀리는 게 정상이다. 한글이 단어 중간에서 끊기지 않게 하는 설정은 `src/app/globals.css` 의 `word-break: keep-all`.

구글 로그인과 회사 팀 자동 참여(구글이 서명한 회사 도메인 필요)는 E2E 로 못 돈다. 팀 역할에 따른 화면 차이는 화면 부품 테스트(`canEdit`)와 서버 테스트(`actionGuards`·`team`)가 나눠서 본다.

## 폴더

| 위치                            | 내용                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/app/(app)/`                | 로그인 후 화면: 캠페인 목록·상세·만들기, 방문 분석(`/analytics`), 설정, 회원 관리(`/admin`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `src/app/login` · `pending`     | 로그인(구글·관리자), 승인 대기 화면                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `src/app/r/[code]`              | 짧은 링크 이동                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `src/app/share/[token]`         | 로그인 없이 보는 공유 리포트                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `src/app/api/export`            | CSV 내려받기 (캠페인 목록·캠페인 링크 표)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `src/app/api/cron`              | 정기 리포트·보관 기간 정리 예약 실행 (`CRON_SECRET`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `src/app/api/collect`           | SDK 수집 받기                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `src/app/api/health`            | 상태 확인 (앱 + DB). 장애 확인 타이머·배포 후 확인이 부른다                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `public/sdk.js`                 | 사이트에 붙이는 SDK 빌드 복사본                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `src/app/api/auth`              | better-auth 엔드포인트                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `src/server/`                   | 서버 로직. `auth`(로그인) `members`(승인·정지·관리자 계정) `team`(팀 자동 참여·역할) `session` `campaigns` `sites` `actions/`(서버 액션, 기능별 파일 · 화면은 `@/server/actions` 에서 가져온다) `metrics`(클릭·전환을 세는 규칙 — 모든 화면·리포트가 같이 쓴다) `redirect/`(클릭 판정·기록) `collect/`(수집 검증·저장) `funnel`(방문·전환 집계) `analytics`(방문 분석) `insights`(전환 경로·이벤트·페이지별 읽은 정도) `retention`(보관 기간 정리) `share`(공유 토큰) `chartNotes`(그래프 메모) `csv` `report/`(Slack·텔레그램·메일 발송·정기 리포트, `period` 주기 날짜 계산) |
| `src/db/`                       | Drizzle 스키마와 연결. 마이그레이션은 `drizzle/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `src/lib/`                      | 서버·화면이 같이 쓰는 순수 함수: `kst`(한국 날짜) `format`(숫자·날짜 표시) 등                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `src/components/`               | 화면 부품 (`auth` `app` `campaigns` `analytics` `settings` `admin` · `common` 은 공용). 서버 액션으로 저장하는 폼은 `common/useActionForm`(React Hook Form + 거절·실패 처리)을 쓴다. 부품 테스트는 각 폴더의 `__tests__/`                                                                                                                                                                                                                                                                                                                                                      |
| `src/test/`                     | 테스트 공통: `db.ts`(메모리 DB) `setup.ts`(jsdom 준비·모달 비우기) `render.tsx`(공급자로 감싸 그리기)                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `deploy/`                       | VM 준비(`setup-vm.sh`)·배포(`deploy.sh`)·백업·예약 작업 호출(`run-cron.sh`)·장애 확인(`health-check.sh`) 스크립트, systemd 유닛, Caddyfile, Postgres 설정, env 틀                                                                                                                                                                                                                                                                                                                                                                                                              |
| `scripts/package-standalone.sh` | 운영 빌드에 `public/`·`.next/static`·`drizzle/` 를 채워 `dist/tracker.tgz` 로 묶기                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `scripts/sync-sdk.mjs`          | `pnpm sdk:sync`: tracker-sdk 빌드 → `public/sdk.js` · `src/server/collect/sdkContract.ts` (프로토콜 확인·머리말)                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `docs/ga4-comparison.md`        | GA4 와 1주 숫자 비교 절차·정의 대조표                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `e2e/`                          | Playwright: 가입 → 승인 → 링크 → 클릭 → 정지, 캠페인 수정·보관, 설정 저장(사이트·채널·전환·리포트), 접근 제한, 폰 폭 화면, 실제 SDK 로 클릭 → 방문 → 전환 → 방문 분석·메모·CSV·공유(끊으면 404)                                                                                                                                                                                                                                                                                                                                                                                |
| `.github/workflows/`            | CI(`ci.yml`, 푸시·PR 마다 검사) · 배포(`deploy.yml`, 직접 실행)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

## 기술 스택

| 영역   | 사용                                                                                            |
| ------ | ----------------------------------------------------------------------------------------------- |
| 기반   | Next.js 16 App Router, React 19, TypeScript                                                     |
| 화면   | `@nemo0824/ui` + `@nemo0824/tokens`(프리셋 brand-dark) + Tailwind v4, 차트 `@nemo0824/ui/chart` |
| 데이터 | Drizzle ORM. 운영 Postgres(postgres.js), 로컬·테스트 PGlite                                     |
| 로그인 | better-auth (구글 OAuth, 관리자 이메일·비밀번호, httpOnly 쿠키, 시도 횟수 제한)                 |
| 검사   | vitest(+ React Testing Library·jsdom), Playwright, ESLint(nemo 토큰 규칙), Prettier             |

템플릿에서 온 TanStack Query·ky·Zustand 는 아직 쓰는 곳이 거의 없다. 필요 없으면 정리한다.
