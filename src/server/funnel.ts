/**
 * 클릭 → 방문 → 전환 중 "방문·전환" 숫자 (SDK 수집으로 쌓인 것).
 * - 방문: 짧은 링크의 클릭 ID(tk_cid)로 이어진 방문만 그 링크의 방문으로 센다
 * - 전환: 그 방문 안에 "전환 이벤트"(설정에서 지정한 이름)가 하나라도 있으면 1 [결정 26.12.17]
 *   저장하지 않고 읽을 때 계산한다 → 전환 목록을 바꾸면 과거 숫자도 새 기준이 된다
 */
import {and, count, countDistinct, eq, gte, inArray, isNotNull, max} from 'drizzle-orm';

import {events, sites, visits} from '@/db/schema';

import type {Db} from '@/db';

export interface LinkFunnel {
  visits: number;
  conversions: number;
}

export async function getConversionEvents(db: Db, siteId: string): Promise<string[]> {
  const [row] = await db
    .select({names: sites.conversionEvents})
    .from(sites)
    .where(eq(sites.id, siteId));
  return row?.names ?? [];
}

/** 링크별 방문·전환. 방문이 없는 링크는 결과에 없다 (0 으로 본다) */
export async function linkFunnels(db: Db, siteId: string): Promise<Map<string, LinkFunnel>> {
  const visitRows = await db
    .select({linkId: visits.linkId, visits: count()})
    .from(visits)
    .where(and(eq(visits.siteId, siteId), isNotNull(visits.linkId)))
    .groupBy(visits.linkId);

  const names = await getConversionEvents(db, siteId);
  const conversionRows = names.length
    ? await db
        .select({linkId: visits.linkId, conversions: countDistinct(visits.id)})
        .from(visits)
        .innerJoin(events, and(eq(events.visitId, visits.id), eq(events.siteId, visits.siteId)))
        .where(
          and(
            eq(visits.siteId, siteId),
            isNotNull(visits.linkId),
            eq(events.type, 'event'),
            inArray(events.name, names)
          )
        )
        .groupBy(visits.linkId)
    : [];

  const result = new Map<string, LinkFunnel>();
  for (const row of visitRows) {
    if (row.linkId) result.set(row.linkId, {visits: row.visits, conversions: 0});
  }
  for (const row of conversionRows) {
    if (!row.linkId) continue;
    const entry = result.get(row.linkId) ?? {visits: 0, conversions: 0};
    entry.conversions = row.conversions;
    result.set(row.linkId, entry);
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
    .where(
      and(eq(visits.siteId, siteId), gte(visits.startedAt, new Date(now.getTime() - 86_400_000)))
    );
  return {lastReceivedAt: last?.at ?? null, visits24h: recent?.n ?? 0};
}
