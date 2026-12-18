/**
 * Next 서버가 시작할 때 한 번 실행된다.
 * 운영(DATABASE_URL 있음)이면 먼저 마이그레이션을 적용한다. 로컬 PGlite 는 `pnpm db:migrate`(dev 스크립트)가 맡는다.
 * 슈퍼어드민 계정(SUPER_ADMIN_ID)이 없으면 SUPER_ADMIN_PASSWORD 로 만든다. 있으면 비밀번호는 건드리지 않는다.
 * 비밀번호는 로그에 남기지 않는다
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  if (process.env.NEXT_PHASE === 'phase-production-build') return;
  const databaseUrl = process.env.DATABASE_URL;
  if (databaseUrl) {
    const {migratePostgres} = await import('./db/migrate');
    await migratePostgres(databaseUrl);
    console.info('[tracker] 마이그레이션 확인 완료');
  }

  const adminId = process.env.SUPER_ADMIN_ID;
  if (!adminId) {
    console.warn(
      '[tracker] SUPER_ADMIN_ID 가 없어 관리자 계정이 없습니다. 회원 승인을 할 수 없습니다.'
    );
    return;
  }

  const {getDb} = await import('./db');
  const {ensureSuperAdmin} = await import('./server/members');
  const result = await ensureSuperAdmin(getDb(), adminId, process.env.SUPER_ADMIN_PASSWORD);
  if (result === 'created') console.info(`[tracker] 슈퍼어드민 계정을 만들었습니다: ${adminId}`);
  if (result === 'skipped')
    console.warn(
      '[tracker] 슈퍼어드민 계정을 만들지 못했습니다. SUPER_ADMIN_ID 형식(영문 소문자·숫자 3~32자)과 SUPER_ADMIN_PASSWORD(8자 이상)를 확인하세요.'
    );
}
