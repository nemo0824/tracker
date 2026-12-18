/**
 * 방문 분석 (계획 문서 §3 정의를 그대로 따른다).
 * - 방문자: 브라우저 고유 ID(uid) 수 / 방문: 10분 규칙으로 SDK 가 나눈 방문(visits 행)
 * - 신규 방문자: 기간 안에 처음 본(first_seen_at) 고유 ID. 저장이 막힌 임시 ID 는 신규로 세지 않는다
 * - 재방문자: 기간 안의 방문 중, 그 방문 전에 같은 사람의 방문이 1번 이상 있던 사람
 * - 참여: 10초 이상 · 2페이지 이상(저장된 engaged) **또는 전환이 있었던 방문**(읽을 때 계산). 나머지는 이탈
 * - 날짜는 한국 시간 하루 단위
 *
 * 상관 서브쿼리 안에서 바깥 표 컬럼을 쓰면 drizzle 이 표 이름을 빼고 내보낼 수 있어(링크 수 집계 때 겪음),
 * 바깥 visits 컬럼은 따옴표 붙인 이름("visits"."uid")으로 직접 쓴다
 */
import {and, count, desc, eq, gte, isNotNull, sql} from 'drizzle-orm';

import {events, visitors, visits} from '@/db/schema';

import {lastKstDays} from './campaigns';
import {getConversionEvents} from './funnel';

import type {Db} from '@/db';
import type {SQL} from 'drizzle-orm';

export const PERIODS = [7, 30, 90] as const;
export type Period = (typeof PERIODS)[number];

export function parsePeriod(value: string | undefined): Period {
  const n = Number(value);
  return (PERIODS as readonly number[]).includes(n) ? (n as Period) : 7;
}

/** 기간 첫날(한국 시간) 0시 */
export function periodStart(now: Date, days: number): Date {
  const first = lastKstDays(now, days)[0]!;
  return new Date(`${first}T00:00:00+09:00`);
}

const REALTIME_MS = 5 * 60 * 1000;
const BREAKDOWN_LIMIT = 10;

const visitDay = sql<string>`to_char(${visits.startedAt} at time zone 'Asia/Seoul', 'YYYY-MM-DD')`;

/** 이 방문에 전환 이벤트가 있었나 (이름 목록이 비면 항상 거짓) */
export function convertedExpr(names: string[]): SQL {
  if (!names.length) return sql`false`;
  const list = sql.join(
    names.map((n) => sql`${n}`),
    sql`, `
  );
  return sql`exists (select 1 from events ce where ce.visit_id = "visits"."id" and ce.site_id = "visits"."site_id" and ce.type = 'event' and ce.name in (${list}))`;
}

/** 유입(마지막 유입 = 이 방문의 출처): UTM 이 있으면 source / medium, 없으면 이전 사이트(referral), 둘 다 없으면 직접 */
export const visitSourceLabel = sql<string>`case
    when ${visits.source} is not null then ${visits.source} || ' / ' || coalesce(${visits.medium}, '(none)')
    when ${visits.referrerHost} is not null then ${visits.referrerHost} || ' / referral'
    else '(직접) / (none)' end`;

const hadEarlierVisit = sql`exists (select 1 from visits pv where pv.site_id = "visits"."site_id" and pv.uid = "visits"."uid" and pv.started_at < "visits"."started_at")`;

export interface AnalyticsSummary {
  visitors: number;
  newVisitors: number;
  returningVisitors: number;
  visits: number;
  engagedVisits: number;
  conversions: number;
  /** 방문자 1명당 평균 참여 시간(ms) — 탭이 화면에 보인 시간만 */
  avgEngagementMsPerVisitor: number;
  /** 최근 5분 안에 활동한 방문자 */
  realtime: number;
}

export interface BreakdownRow {
  label: string;
  visitors: number;
  visits: number;
  conversions: number;
}

export interface AnalyticsReport {
  period: Period;
  summary: AnalyticsSummary;
  /** 날짜별(오래된 날부터) 방문자·방문 */
  daily: Array<{date: string; visitors: number; visits: number}>;
  sources: BreakdownRow[];
  campaigns: BreakdownRow[];
  landingPages: BreakdownRow[];
  pages: Array<{label: string; views: number; visitors: number}>;
  devices: BreakdownRow[];
  browsers: BreakdownRow[];
  os: BreakdownRow[];
  inApp: BreakdownRow[];
  /** 국가는 CDN 헤더가 있을 때만 채워진다. 전부 비면 빈 배열 */
  countries: BreakdownRow[];
  /** utm_content(광고 소재) · utm_term(검색어) · 브라우저 언어. 값이 있는 방문만, 없으면 빈 배열 */
  contents: BreakdownRow[];
  terms: BreakdownRow[];
  languages: BreakdownRow[];
}

export async function getAnalytics(
  db: Db,
  siteId: string,
  period: Period,
  now: Date
): Promise<AnalyticsReport> {
  const since = periodStart(now, period);
  const names = await getConversionEvents(db, siteId);
  const converted = convertedExpr(names);
  const inPeriod = and(eq(visits.siteId, siteId), gte(visits.startedAt, since));

  const [totals] = await db
    .select({
      visitors: sql<number>`count(distinct ${visits.uid})`.mapWith(Number),
      returningVisitors:
        sql<number>`count(distinct ${visits.uid}) filter (where ${hadEarlierVisit})`.mapWith(
          Number
        ),
      visits: count(),
      engagedVisits: sql<number>`count(*) filter (where ${visits.engaged} or ${converted})`.mapWith(
        Number
      ),
      conversions: sql<number>`count(*) filter (where ${converted})`.mapWith(Number),
      engagementMs: sql<number>`coalesce(sum(${visits.engagementMs}), 0)`.mapWith(Number),
    })
    .from(visits)
    .where(inPeriod);

  const [fresh] = await db
    .select({n: count()})
    .from(visitors)
    .where(
      and(
        eq(visitors.siteId, siteId),
        eq(visitors.idPersistent, true),
        gte(visitors.firstSeenAt, since)
      )
    );

  const [live] = await db
    .select({n: sql<number>`count(distinct ${visits.uid})`.mapWith(Number)})
    .from(visits)
    .where(
      and(
        eq(visits.siteId, siteId),
        gte(visits.lastActivityAt, new Date(now.getTime() - REALTIME_MS))
      )
    );

  const dailyRows = await db
    .select({
      day: visitDay,
      visitors: sql<number>`count(distinct ${visits.uid})`.mapWith(Number),
      visits: count(),
    })
    .from(visits)
    .where(inPeriod)
    .groupBy(visitDay);

  /** 방문 기준 묶음 집계: 방문자·방문·전환, 방문 많은 순 상위 10 (filter 가 있으면 그 방문만) */
  const breakdownWhere = async (
    label: SQL<string>,
    filter: SQL | undefined,
    withVisitor = false
  ): Promise<BreakdownRow[]> => {
    const base = db
      .select({
        label,
        visitors: sql<number>`count(distinct ${visits.uid})`.mapWith(Number),
        visits: count(),
        conversions: sql<number>`count(*) filter (where ${converted})`.mapWith(Number),
      })
      .from(visits);
    const joined = withVisitor
      ? base.innerJoin(
          visitors,
          and(eq(visitors.siteId, visits.siteId), eq(visitors.uid, visits.uid))
        )
      : base;
    return joined
      .where(filter ? and(inPeriod, filter) : inPeriod)
      .groupBy(label)
      .orderBy(desc(count()), label)
      .limit(BREAKDOWN_LIMIT);
  };
  const breakdown = (label: SQL<string>, withVisitor = false) =>
    breakdownWhere(label, undefined, withVisitor);

  const campaignLabel = sql<string>`coalesce(${visits.campaign}, '(캠페인 없음)')`;
  const landingLabel = sql<string>`coalesce(split_part(${visits.landingPath}, '?', 1), '/')`;
  const deviceLabel = sql<string>`coalesce(${visitors.device}, 'other')`;
  const browserLabel = sql<string>`coalesce(${visitors.browser}, 'other')`;
  const osLabel = sql<string>`coalesce(${visitors.os}, 'other')`;
  const inAppLabel = sql<string>`coalesce(${visits.inApp}, '일반 브라우저')`;
  const countryLabel = sql<string>`${visitors.country}`;

  // 광고 소재·검색어·언어: 값이 있는 방문만 센다 (없으면 표를 숨긴다)
  const contentLabel = sql<string>`${visits.content}`;
  const termLabel = sql<string>`${visits.term}`;
  const languageLabel = sql<string>`lower(split_part(${visitors.language}, '-', 1))`;
  const [contents, terms, languages] = await Promise.all([
    breakdownWhere(contentLabel, isNotNull(visits.content)),
    breakdownWhere(termLabel, isNotNull(visits.term)),
    breakdownWhere(languageLabel, isNotNull(visitors.language), true),
  ]);

  const [sources, campaignRows, landingPages, devices, browsers, os, inApp] = await Promise.all([
    breakdown(visitSourceLabel),
    breakdown(campaignLabel),
    breakdown(landingLabel),
    breakdown(deviceLabel, true),
    breakdown(browserLabel, true),
    breakdown(osLabel, true),
    breakdown(inAppLabel),
  ]);

  const countryRows = await db
    .select({
      label: countryLabel,
      visitors: sql<number>`count(distinct ${visits.uid})`.mapWith(Number),
      visits: count(),
      conversions: sql<number>`count(*) filter (where ${converted})`.mapWith(Number),
    })
    .from(visits)
    .innerJoin(visitors, and(eq(visitors.siteId, visits.siteId), eq(visitors.uid, visits.uid)))
    .where(and(inPeriod, isNotNull(visitors.country)))
    .groupBy(countryLabel)
    .orderBy(desc(count()), countryLabel)
    .limit(BREAKDOWN_LIMIT);

  const pagePath = sql<string>`split_part(${events.path}, '?', 1)`;
  const pages = await db
    .select({
      label: pagePath,
      views: count(),
      visitors: sql<number>`count(distinct ${events.uid})`.mapWith(Number),
    })
    .from(events)
    .where(
      and(eq(events.siteId, siteId), eq(events.type, 'page_view'), gte(events.occurredAt, since))
    )
    .groupBy(pagePath)
    .orderBy(desc(count()), pagePath)
    .limit(BREAKDOWN_LIMIT);

  const visitorsTotal = totals?.visitors ?? 0;
  return {
    period,
    summary: {
      visitors: visitorsTotal,
      newVisitors: fresh?.n ?? 0,
      returningVisitors: totals?.returningVisitors ?? 0,
      visits: totals?.visits ?? 0,
      engagedVisits: totals?.engagedVisits ?? 0,
      conversions: totals?.conversions ?? 0,
      avgEngagementMsPerVisitor: visitorsTotal
        ? Math.round((totals?.engagementMs ?? 0) / visitorsTotal)
        : 0,
      realtime: live?.n ?? 0,
    },
    daily: lastKstDays(now, period).map((date) => {
      const row = dailyRows.find((r) => r.day === date);
      return {date, visitors: row?.visitors ?? 0, visits: row?.visits ?? 0};
    }),
    sources,
    campaigns: campaignRows,
    landingPages,
    pages,
    devices,
    browsers,
    os,
    inApp,
    countries: countryRows,
    contents,
    terms,
    languages,
  };
}
