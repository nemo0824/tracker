/**
 * 방문 분석의 "더 깊은" 지표 — SDK 가 이미 보내고 저장하던 값을 화면용으로 묶는다 (SDK 수정 없음).
 *
 * - 전환 경로: 전환된 방문을 **마지막 유입**(그 방문의 출처)과 **처음 유입**(그 사람이 맨 처음 온 출처, SDK firstTouch)으로 나란히 센다.
 *   "7일 전 1편을 보고 왔다가 오늘 검색으로 들어와 문의" 같은 사람은 마지막=검색, 처음=1편 으로 잡힌다.
 * - 전환까지 걸린 시간: 처음 온 때(firstTouch.at 과 first_seen_at 중 이른 쪽) → 전환된 방문 시작
 * - 페이지별 읽은 정도: SDK 는 페이지를 떠날 때마다 "지난번 이후 보인 시간·최대 스크롤"을 보낸다
 *   → (방문, 페이지)마다 시간은 더하고 스크롤은 최댓값, 그다음 페이지별 평균
 * - 이벤트: track() 이름별 횟수·사람 수, 자주 나온 속성값
 * - 로그인 사용자: identify 로 연결된 계정 수 (기간 안에 방문이 있는 사람만)
 *
 * 바깥 표 컬럼은 따옴표 이름("visits"."uid")으로 직접 쓴다 (drizzle 상관 서브쿼리 함정 — analytics.ts 참고)
 */
import {and, count, desc, eq, gte, inArray, lte, max, sql, sum} from 'drizzle-orm';

import {accountLinks, events, visitors, visits} from '@/db/schema';

import {periodStart, visitSourceLabel} from './analytics';
import {convertedExpr, getConversionEvents} from './metrics';

import type {Period} from './analytics';
import type {Db} from '@/db';

const LIMIT = 10;
const EVENT_LIMIT = 15;
const PROPS_PER_EVENT = 3;

export interface PathRow {
  label: string;
  /** 이 출처로 들어온 방문에서 전환 (마지막 유입 기준) */
  lastTouch: number;
  /** 이 출처로 처음 왔던 사람의 전환 (처음 유입 기준) */
  firstTouch: number;
}

export interface TimeToConvert {
  sameDay: number;
  within7Days: number;
  within30Days: number;
  over30Days: number;
}

export interface PageEngagementRow {
  label: string;
  /** 이 페이지에서 시간·스크롤이 기록된 방문 수 */
  visits: number;
  avgEngagementMs: number;
  /** 0~100 */
  avgScrollDepth: number;
}

export interface EventRow {
  name: string;
  count: number;
  visitors: number;
  isConversion: boolean;
  /** "plan=pro (12)" 처럼 자주 나온 속성값 */
  topProps: string[];
}

export interface Insights {
  conversions: number;
  /** 처음 유입과 마지막 유입이 다른 전환 수 */
  crossChannel: number;
  paths: PathRow[];
  timeToConvert: TimeToConvert;
  pages: PageEngagementRow[];
  events: EventRow[];
  loggedInAccounts: number;
}

/** 처음 유입 라벨 — visitors.first_touch(jsonb) 에서 visitSourceLabel 과 같은 규칙으로 */
const firstTouchLabel = sql<string>`case
    when ${visitors.firstTouch} -> 'attribution' ->> 'source' is not null
      then (${visitors.firstTouch} -> 'attribution' ->> 'source') || ' / ' || coalesce(${visitors.firstTouch} -> 'attribution' ->> 'medium', '(none)')
    when ${visitors.firstTouch} ->> 'referrerHost' is not null
      then (${visitors.firstTouch} ->> 'referrerHost') || ' / referral'
    else '(직접) / (none)' end`;

/** 처음 온 시각: SDK 가 기억한 첫 유입 시각과 서버가 처음 본 시각 중 이른 쪽 */
const firstArrival = sql`least(
    ${visitors.firstSeenAt},
    coalesce(to_timestamp((${visitors.firstTouch} ->> 'at')::double precision / 1000.0), ${visitors.firstSeenAt})
  )`;

export async function getInsights(
  db: Db,
  siteId: string,
  period: Period,
  now: Date
): Promise<Insights> {
  const since = periodStart(now, period);
  const names = await getConversionEvents(db, siteId);
  const converted = convertedExpr(names);
  const convertedInPeriod = and(eq(visits.siteId, siteId), gte(visits.startedAt, since), converted);
  const visitorJoin = and(eq(visitors.siteId, visits.siteId), eq(visitors.uid, visits.uid));

  const [lastRows, firstRows, [timing]] = await Promise.all([
    db
      .select({label: visitSourceLabel, n: count()})
      .from(visits)
      .innerJoin(visitors, visitorJoin)
      .where(convertedInPeriod)
      .groupBy(visitSourceLabel),
    db
      .select({label: firstTouchLabel, n: count()})
      .from(visits)
      .innerJoin(visitors, visitorJoin)
      .where(convertedInPeriod)
      .groupBy(firstTouchLabel),
    db
      .select({
        total: count(),
        cross:
          sql<number>`count(*) filter (where ${firstTouchLabel} <> ${visitSourceLabel})`.mapWith(
            Number
          ),
        sameDay:
          sql<number>`count(*) filter (where ${visits.startedAt} - ${firstArrival} < interval '1 day')`.mapWith(
            Number
          ),
        within7:
          sql<number>`count(*) filter (where ${visits.startedAt} - ${firstArrival} >= interval '1 day' and ${visits.startedAt} - ${firstArrival} < interval '7 days')`.mapWith(
            Number
          ),
        within30:
          sql<number>`count(*) filter (where ${visits.startedAt} - ${firstArrival} >= interval '7 days' and ${visits.startedAt} - ${firstArrival} < interval '30 days')`.mapWith(
            Number
          ),
        over30:
          sql<number>`count(*) filter (where ${visits.startedAt} - ${firstArrival} >= interval '30 days')`.mapWith(
            Number
          ),
      })
      .from(visits)
      .innerJoin(visitors, visitorJoin)
      .where(convertedInPeriod),
  ]);

  const byLabel = new Map<string, PathRow>();
  for (const row of lastRows) {
    byLabel.set(row.label, {label: row.label, lastTouch: row.n, firstTouch: 0});
  }
  for (const row of firstRows) {
    const existing = byLabel.get(row.label);
    if (existing) existing.firstTouch = row.n;
    else byLabel.set(row.label, {label: row.label, lastTouch: 0, firstTouch: row.n});
  }
  const paths = [...byLabel.values()]
    .sort(
      (a, b) =>
        Math.max(b.lastTouch, b.firstTouch) - Math.max(a.lastTouch, a.firstTouch) ||
        a.label.localeCompare(b.label)
    )
    .slice(0, LIMIT);

  // 페이지별: (방문, 페이지)마다 시간 합·스크롤 최댓값 → 페이지별 평균
  const pagePath = sql<string>`split_part(${events.path}, '?', 1)`;
  const perVisitPage = db
    .select({
      path: pagePath.as('path'),
      ms: sum(events.engagementMs).mapWith(Number).as('ms'),
      scroll: max(events.scrollDepth).as('scroll'),
    })
    .from(events)
    .where(
      and(eq(events.siteId, siteId), eq(events.type, 'engagement'), gte(events.occurredAt, since))
    )
    .groupBy(events.visitId, pagePath)
    .as('pe');
  const pageRows = await db
    .select({
      label: perVisitPage.path,
      visits: count(),
      avgMs: sql<number>`coalesce(avg(${perVisitPage.ms}), 0)`.mapWith(Number),
      avgScroll: sql<number>`coalesce(avg(${perVisitPage.scroll}), 0)`.mapWith(Number),
    })
    .from(perVisitPage)
    .groupBy(perVisitPage.path)
    .orderBy(desc(count()), perVisitPage.path)
    .limit(LIMIT);

  // 이벤트 이름별
  const eventRows = await db
    .select({
      name: sql<string>`${events.name}`,
      count: count(),
      visitors: sql<number>`count(distinct ${events.uid})`.mapWith(Number),
    })
    .from(events)
    .where(and(eq(events.siteId, siteId), eq(events.type, 'event'), gte(events.occurredAt, since)))
    .groupBy(events.name)
    .orderBy(desc(count()), events.name)
    .limit(EVENT_LIMIT);

  // 자주 나온 속성값: jsonb 를 (키, 값) 줄로 펼친 뒤 센다 (집합 반환 함수는 GROUP BY 에 못 써서 한 번 감싼다).
  // 이름마다 상위 3개만 — 전체에서 자르면 값이 매번 다른 속성(id·주소)을 가진 이벤트 하나가 자리를 다 먹는다
  const topNames = eventRows.map((row) => row.name);
  const propPairs = db
    .select({
      name: sql<string>`${events.name}`.as('name'),
      key: sql<string>`(jsonb_each_text(${events.props})).key`.as('key'),
      value: sql<string>`(jsonb_each_text(${events.props})).value`.as('value'),
    })
    .from(events)
    .where(
      and(
        eq(events.siteId, siteId),
        eq(events.type, 'event'),
        gte(events.occurredAt, since),
        inArray(events.name, topNames.length ? topNames : ['']),
        sql`jsonb_typeof(${events.props}) = 'object'`
      )
    )
    .as('kv');
  const ranked = db
    .select({
      name: propPairs.name,
      key: propPairs.key,
      value: propPairs.value,
      n: count().as('n'),
      rank: sql<number>`row_number() over (partition by ${propPairs.name} order by count(*) desc, ${propPairs.key}, ${propPairs.value})`.as(
        'rank'
      ),
    })
    .from(propPairs)
    .groupBy(propPairs.name, propPairs.key, propPairs.value)
    .as('ranked');
  const propRows = topNames.length
    ? await db
        .select({name: ranked.name, key: ranked.key, value: ranked.value, n: ranked.n})
        .from(ranked)
        .where(lte(ranked.rank, PROPS_PER_EVENT))
        .orderBy(ranked.name, ranked.rank)
    : [];
  const conversionSet = new Set(names);
  const eventsOut: EventRow[] = eventRows.map((row) => ({
    name: row.name,
    count: row.count,
    visitors: row.visitors,
    isConversion: conversionSet.has(row.name),
    topProps: propRows
      .filter((p) => p.name === row.name)
      .slice(0, PROPS_PER_EVENT)
      .map((p) => `${p.key}=${p.value} (${p.n})`),
  }));

  const [loggedIn] = await db
    .select({n: sql<number>`count(distinct ${accountLinks.accountId})`.mapWith(Number)})
    .from(accountLinks)
    .where(
      and(
        eq(accountLinks.siteId, siteId),
        sql`exists (select 1 from visits v where v.site_id = "account_links"."site_id" and v.uid = "account_links"."uid" and v.started_at >= ${since.toISOString()}::timestamptz)`
      )
    );

  return {
    conversions: timing?.total ?? 0,
    crossChannel: timing?.cross ?? 0,
    paths,
    timeToConvert: {
      sameDay: timing?.sameDay ?? 0,
      within7Days: timing?.within7 ?? 0,
      within30Days: timing?.within30 ?? 0,
      over30Days: timing?.over30 ?? 0,
    },
    pages: pageRows.map((row) => ({
      label: row.label,
      visits: row.visits,
      avgEngagementMs: Math.round(row.avgMs),
      avgScrollDepth: Math.round(row.avgScroll),
    })),
    events: eventsOut,
    loggedInAccounts: loggedIn?.n ?? 0,
  };
}
