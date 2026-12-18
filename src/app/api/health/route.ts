import {sql} from 'drizzle-orm';

import {getDb} from '@/db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** DB 가 답하지 않을 때 무한정 기다리지 않게 (장애 확인 타이머가 5분마다 부른다) */
const DB_TIMEOUT_MS = 5_000;

/**
 * 상태 확인: 앱이 떠 있고 DB 에 `select 1` 이 되면 200, 아니면 503.
 * 로그인 없이 부를 수 있으므로 오류 내용·버전 같은 정보는 내보내지 않는다
 */
export async function GET() {
  const headers = {'Cache-Control': 'no-store'};
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      getDb().execute(sql`select 1`),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('DB 응답 시간 초과')), DB_TIMEOUT_MS);
      }),
    ]);
    return Response.json({ok: true, db: 'ok'}, {headers});
  } catch (error) {
    console.error('[tracker] 상태 확인: DB 실패', error instanceof Error ? error.message : error);
    return Response.json({ok: false, db: 'error'}, {status: 503, headers});
  } finally {
    clearTimeout(timer);
  }
}
