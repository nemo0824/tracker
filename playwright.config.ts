import {defineConfig, devices} from '@playwright/test';

// 다른 개발 서버가 4310 을 쓰고 있으면 E2E_PORT 로 바꾼다 (e2e/helpers.ts 도 같은 값을 읽는다)
const PORT = Number(process.env.E2E_PORT ?? 4310);
const DB_DIR = './.data/e2e';
/** E2E 의 슈퍼어드민 아이디·비밀번호 (e2e/links.spec.ts 와 같은 값, 테스트 전용) */
const E2E_ADMIN = 'e2eadmin';
const E2E_ADMIN_PASSWORD = 'e2e-admin-pass';

/**
 * 운영과 같은 Postgres 로 돌리고 싶으면 E2E_DATABASE_URL 에 빈 DB 주소를 준다 (마이그레이션은 서버 시작 때 자동).
 * 없으면 매번 새 PGlite 폴더.
 */
const E2E_DATABASE_URL = process.env.E2E_DATABASE_URL;
const ENV = `SUPER_ADMIN_ID=${E2E_ADMIN} SUPER_ADMIN_PASSWORD=${E2E_ADMIN_PASSWORD} TEST_EMAIL_AUTH=1 GOOGLE_CLIENT_ID= GOOGLE_CLIENT_SECRET=`;

/**
 * E2E: 가입 → 캠페인 만들기 → 짧은 링크 열기 → 숫자 확인.
 * 개발 데이터와 섞이지 않게 별도 PGlite 폴더를 매번 새로 만든다.
 * 구글 키는 빈 값으로 덮는다 — next dev 가 개발자의 .env.local 을 읽어도 결과가 같게 (이미 있는 환경변수는 .env 가 덮지 않는다)
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'list',
  // 테스트 하나가 여러 화면을 도는 긴 흐름이고 next dev 는 화면마다 처음에 컴파일한다.
  // 기본 30초는 로컬(맥)에서도 26초로 빠듯하고 CI(느린 러너)에서는 넘는다 → 90초
  timeout: 90_000,
  // next dev 는 화면을 처음 열 때 컴파일한다 → 첫 이동이 기본 5초를 넘길 수 있다
  expect: {timeout: 15_000},
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [{name: 'chromium', use: {...devices['Desktop Chrome']}}],
  webServer: {
    command: E2E_DATABASE_URL
      ? `DATABASE_URL=${E2E_DATABASE_URL} ${ENV} pnpm exec next dev -p ${PORT}`
      : `rm -rf ${DB_DIR} && PGLITE_DIR=${DB_DIR} pnpm db:migrate && PGLITE_DIR=${DB_DIR} ${ENV} pnpm exec next dev -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
