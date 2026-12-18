import {timingSafeEqual} from 'node:crypto';

/**
 * 예약 실행 라우트(/api/cron/*) 공통 문지기.
 * - CRON_SECRET 이 없으면 503 (예약 실행 꺼짐)
 * - `Authorization: Bearer <CRON_SECRET>` 이 아니면 401. 길이가 달라도 500 이 아니라 401 (timingSafeEqual 은 길이가 다르면 던진다)
 * 통과하면 null
 */
export function rejectUnlessCron(request: Request): Response | null {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({error: '예약 실행이 꺼져 있습니다.'}, {status: 503});
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(request.headers.get('authorization') ?? '');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return Response.json({error: '권한이 없습니다.'}, {status: 401});
  }
  return null;
}
