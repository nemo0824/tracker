/**
 * 환경변수 TypeScript 타입 정의
 *
 * 모든 NEXT_PUBLIC_ 접두사 환경변수는 클라이언트에 노출됩니다.
 * 민감한 정보(API 키, 시크릿 등)는 절대 NEXT_PUBLIC_ 접두사를 사용하지 마세요.
 */
declare namespace NodeJS {
  interface ProcessEnv {
    /** 이 앱의 바깥 주소 (짧은 링크·로그인 쿠키) */
    readonly APP_URL?: string;

    /** Postgres 연결 주소. 없으면 로컬 PGlite */
    readonly DATABASE_URL?: string;

    /** PGlite 데이터 폴더 (기본 ./.data/pglite) */
    readonly PGLITE_DIR?: string;

    /** 로그인 세션 서명 키 */
    readonly BETTER_AUTH_SECRET?: string;

    /** 클릭 기기 해시에 섞는 값 */
    readonly CLICK_HASH_SALT?: string;

    /** 테스트 전용: "1" 이면 회원 이메일 가입·로그인을 연다 (E2E 용). 운영(NODE_ENV=production)에선 무시 */
    readonly TEST_EMAIL_AUTH?: string;

    /** 구글 로그인 (Google Cloud 콘솔 OAuth 클라이언트). 둘 다 있어야 구글 버튼이 보인다 */
    readonly GOOGLE_CLIENT_ID?: string;
    readonly GOOGLE_CLIENT_SECRET?: string;

    /** 슈퍼어드민 로그인 아이디 (영문 소문자·숫자 3~32자). 회원 승인·정지·API 키 발급 권한 */
    readonly SUPER_ADMIN_ID?: string;

    /** 슈퍼어드민 첫 비밀번호. 계정이 없을 때 서버 시작 시 한 번만 쓴다 */
    readonly SUPER_ADMIN_PASSWORD?: string;

    /**
     * 주간 리포트 예약 실행(POST /api/cron/weekly-report)의 비밀 값. 요청 헤더 Authorization: Bearer <값>.
     * 비우면 예약 실행 주소가 꺼진다(503)
     */
    readonly CRON_SECRET?: string;

    /** 애플리케이션 제목 */
    readonly NEXT_PUBLIC_APP_TITLE?: string;

    /** 애플리케이션 환경 */
    readonly NEXT_PUBLIC_APP_ENV?: 'development' | 'staging' | 'production';
  }
}
