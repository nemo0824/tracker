/**
 * 보관 기간: 원본 기록(방문·이벤트·클릭)은 14개월만 둔다 (GA4 최대 보관과 같게).
 * - 매일 VM 타이머가 /api/cron/retention 으로 부른다
 * - 한 번에 BATCH 줄씩 나눠 지워 표를 오래 잠그지 않는다 (1GB VM)
 * - 지운 뒤 방문이 하나도 안 남은 방문자·로그인 연결도 지운다 → 14개월 넘게 안 온 사람은 다시 오면 "신규"
 * - 사이트·캠페인·링크·메모·공유 설정은 지우지 않는다. 캠페인 누적 숫자는 보관 기간 안의 기록 기준이 된다
 * - 만료된 로그인 세션·인증 토큰도 함께 치운다
 */
import {and, eq, inArray, lt, sql} from 'drizzle-orm';

import {
  accountLinks,
  clicks,
  events,
  links,
  session,
  sites,
  verification,
  visitors,
  visits,
} from '@/db/schema';

import type {Db} from '@/db';

export const DEFAULT_RETENTION_MONTHS = 14;
const BATCH = 2000;

export interface PurgeResult {
  cutoff: string;
  months: number;
  visits: number;
  events: number;
  clicks: number;
  visitors: number;
  accountLinks: number;
  sessions: number;
  verifications: number;
}

/** RETENTION_MONTHS (1~120). 이상한 값이면 기본 14 */
export function retentionMonths(raw = process.env.RETENTION_MONTHS): number {
  const months = Number(raw);
  return Number.isInteger(months) && months >= 1 && months <= 120
    ? months
    : DEFAULT_RETENTION_MONTHS;
}

/** now 에서 months 개월 전 (UTC 달력). 그보다 오래된 기록이 지울 대상 */
export function retentionCutoff(now: Date, months: number): Date {
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - months);
  return cutoff;
}

/** 0 이 나올 때까지 반복해 지운 줄 수를 더한다 */
async function drain(step: () => Promise<number>): Promise<number> {
  let total = 0;
  for (;;) {
    const removed = await step();
    total += removed;
    if (removed < BATCH) return total;
  }
}

export async function purgeExpiredData(
  db: Db,
  now: Date,
  months = retentionMonths()
): Promise<PurgeResult> {
  const cutoff = retentionCutoff(now, months);
  const result: PurgeResult = {
    cutoff: cutoff.toISOString(),
    months,
    visits: 0,
    events: 0,
    clicks: 0,
    visitors: 0,
    accountLinks: 0,
    sessions: 0,
    verifications: 0,
  };

  const siteRows = await db.select({id: sites.id}).from(sites);
  for (const {id: siteId} of siteRows) {
    // 방문과 그 방문의 이벤트 (방문은 14개월을 넘겨 이어지지 않는다)
    result.visits += await drain(async () => {
      const old = await db
        .select({id: visits.id})
        .from(visits)
        .where(and(eq(visits.siteId, siteId), lt(visits.startedAt, cutoff)))
        .limit(BATCH);
      if (old.length === 0) return 0;
      const ids = old.map((row) => row.id);
      const removedEvents = await db
        .delete(events)
        .where(and(eq(events.siteId, siteId), inArray(events.visitId, ids)))
        .returning({id: events.id});
      result.events += removedEvents.length;
      await db.delete(visits).where(inArray(visits.id, ids));
      return ids.length;
    });

    // 방문 없이 남은 오래된 이벤트 (방문 저장 전에 끊긴 경우 등)
    result.events += await drain(async () => {
      const old = await db
        .select({id: events.id})
        .from(events)
        .where(and(eq(events.siteId, siteId), lt(events.occurredAt, cutoff)))
        .limit(BATCH);
      if (old.length === 0) return 0;
      await db.delete(events).where(
        inArray(
          events.id,
          old.map((row) => row.id)
        )
      );
      return old.length;
    });

    // 클릭 (링크를 거쳐 사이트에 묶인다)
    result.clicks += await drain(async () => {
      const old = await db
        .select({id: clicks.id})
        .from(clicks)
        .innerJoin(links, eq(links.id, clicks.linkId))
        .where(and(eq(links.siteId, siteId), lt(clicks.occurredAt, cutoff)))
        .limit(BATCH);
      if (old.length === 0) return 0;
      await db.delete(clicks).where(
        inArray(
          clicks.id,
          old.map((row) => row.id)
        )
      );
      return old.length;
    });

    // 남은 방문이 없는 오래된 방문자 (바깥 표 이름은 따옴표로 직접 — drizzle 상관 서브쿼리 함정)
    result.visitors += await drain(async () => {
      const gone = await db
        .select({uid: visitors.uid})
        .from(visitors)
        .where(
          and(
            eq(visitors.siteId, siteId),
            lt(visitors.firstSeenAt, cutoff),
            sql`not exists (select 1 from visits pv where pv.site_id = "visitors"."site_id" and pv.uid = "visitors"."uid")`
          )
        )
        .limit(BATCH);
      if (gone.length === 0) return 0;
      await db.delete(visitors).where(
        and(
          eq(visitors.siteId, siteId),
          inArray(
            visitors.uid,
            gone.map((row) => row.uid)
          )
        )
      );
      return gone.length;
    });

    // 방문자가 사라진 로그인 연결
    const removedLinks = await db
      .delete(accountLinks)
      .where(
        and(
          eq(accountLinks.siteId, siteId),
          lt(accountLinks.linkedAt, cutoff),
          sql`not exists (select 1 from visitors v where v.site_id = "account_links"."site_id" and v.uid = "account_links"."uid")`
        )
      )
      .returning({uid: accountLinks.uid});
    result.accountLinks += removedLinks.length;
  }

  result.sessions = (
    await db.delete(session).where(lt(session.expiresAt, now)).returning({id: session.id})
  ).length;
  result.verifications = (
    await db
      .delete(verification)
      .where(lt(verification.expiresAt, now))
      .returning({id: verification.id})
  ).length;
  return result;
}
