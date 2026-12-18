import {getDb} from '@/db';
import {rejectUnlessCron} from '@/server/cronAuth';
import {purgeExpiredData} from '@/server/retention';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 보관 기간이 지난 기록 지우기. VM 타이머가 매일 부른다 (CRON_SECRET 필요) */
export async function POST(request: Request) {
  const rejected = rejectUnlessCron(request);
  if (rejected) return rejected;
  const result = await purgeExpiredData(getDb(), new Date());
  return Response.json(result, {headers: {'Cache-Control': 'no-store'}});
}
