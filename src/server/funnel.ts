/**
 * 클릭 → 방문 → 전환 중 "방문·전환" 숫자 (SDK 수집으로 쌓인 것).
 * - 방문: 짧은 링크의 클릭 ID(tk_cid)로 이어진 방문만 그 링크의 방문으로 센다
 * - 전환: 무엇을 전환으로 세는지는 metrics.ts
 */
import {and, count, eq, gte, isNotNull, max} from 'drizzle-orm';

import {visits} from '@/db/schema';
import {DAY_MS} from '@/lib/kst';

import {countConversions, getConversionEvents} from './metrics';

import type {Db} from '@/db';

export interface LinkFunnel {
  visits: number;
  conversions: number;
}

/** 링크별 방문·전환. 방문이 없는 링크는 결과에 없다 (0 으로 본다) */
export async function linkFunnels(db: Db, siteId: string): Promise<Map<string, LinkFunnel>> {
  const names = await getConversionEvents(db, siteId);
  const rows = await db
    .select({linkId: visits.linkId, visits: count(), conversions: countConversions(names)})
    .from(visits)
    .where(and(eq(visits.siteId, siteId), isNotNull(visits.linkId)))
    .groupBy(visits.linkId);

  const result = new Map<string, LinkFunnel>();
  for (const row of rows) {
    if (row.linkId) result.set(row.linkId, {visits: row.visits, conversions: row.conversions});
  }
  return result;
}

/** 여러 링크의 방문·전환 합 */
export function sumFunnels(funnels: Map<string, LinkFunnel>, linkIds: string[]): LinkFunnel {
  return linkIds.reduce(
    (sum, id) => {
      const f = funnels.get(id);
      return f
        ? {visits: sum.visits + f.visits, conversions: sum.conversions + f.conversions}
        : sum;
    },
    {visits: 0, conversions: 0}
  );
}

export interface InstallStatus {
  /** SDK 요청을 마지막으로 받은 시각. 한 번도 없으면 null */
  lastReceivedAt: Date | null;
  /** 최근 24시간 방문 수 */
  visits24h: number;
}

/** 설정 화면의 "설치 확인" */
export async function getInstallStatus(db: Db, siteId: string, now: Date): Promise<InstallStatus> {
  const [last] = await db
    .select({at: max(visits.lastActivityAt)})
    .from(visits)
    .where(eq(visits.siteId, siteId));
  const [recent] = await db
    .select({n: count()})
    .from(visits)
    .where(and(eq(visits.siteId, siteId), gte(visits.startedAt, new Date(now.getTime() - DAY_MS))));
  return {lastReceivedAt: last?.at ?? null, visits24h: recent?.n ?? 0};
}
