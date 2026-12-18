import {getDb} from '@/db';
import {rejectUnlessCron} from '@/server/cronAuth';
import {runWeeklyReports} from '@/server/report/weekly';
import {getPublicBaseUrl} from '@/server/urls';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 주간 리포트 예약 실행. VM 타이머가 주 1회 부른다 (CRON_SECRET 필요) */
export async function POST(request: Request) {
  const rejected = rejectUnlessCron(request);
  if (rejected) return rejected;
  const summary = await runWeeklyReports(getDb(), new Date(), await getPublicBaseUrl());
  return Response.json(summary, {headers: {'Cache-Control': 'no-store'}});
}
