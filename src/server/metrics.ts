/**
 * 숫자를 세는 규칙 — 캠페인 화면·방문 분석·전환 경로·정기 리포트가 모두 이 파일의 정의를 쓴다.
 * 화면마다 따로 적으면 한 곳만 고쳤을 때 숫자가 갈라진다 (__tests__/metricsConsistency.test.ts 가 검사)
 *
 * - 클릭: 봇이 아닌 클릭. 고유 클릭은 그중 같은 기기의 10분 안 재클릭을 뺀 것
 * - 전환: 방문 안에 "전환 이벤트"(설정에서 지정한 이름)가 하나라도 있으면 1 [결정 26.12.17]
 *   저장하지 않고 읽을 때 계산한다 → 전환 목록을 바꾸면 과거 숫자도 새 기준이 된다
 */
import {eq, sql} from 'drizzle-orm';

import {clicks, sites} from '@/db/schema';

import type {Db} from '@/db';
import type {SQL} from 'drizzle-orm';
import type {AnyPgColumn} from 'drizzle-orm/pg-core';

export const humanClicks = sql<number>`count(*) filter (where ${clicks.isBot} = false)`.mapWith(
  Number
);
export const uniqueClicks =
  sql<number>`count(*) filter (where ${clicks.isBot} = false and ${clicks.isUnique})`.mapWith(
    Number
  );
export const botClicks = sql<number>`count(*) filter (where ${clicks.isBot})`.mapWith(Number);

/** 그 시각의 한국 날짜 'YYYY-MM-DD' (SQL). 날짜별로 묶을 때 쓴다 */
export function kstDayOf(column: AnyPgColumn): SQL<string> {
  return sql<string>`to_char(${column} at time zone 'Asia/Seoul', 'YYYY-MM-DD')`;
}

/** 설정에서 전환으로 지정한 이벤트 이름 */
export async function getConversionEvents(db: Db, siteId: string): Promise<string[]> {
  const [row] = await db
    .select({names: sites.conversionEvents})
    .from(sites)
    .where(eq(sites.id, siteId));
  return row?.names ?? [];
}

/**
 * 이 방문에 전환 이벤트가 있었나 (이름 목록이 비면 항상 거짓). visits 를 읽는 쿼리 안에서만 쓴다.
 * 상관 서브쿼리 안에서 바깥 표 컬럼을 쓰면 drizzle 이 표 이름을 빼고 내보낼 수 있어 "visits"."id" 로 직접 쓴다
 */
export function convertedExpr(names: string[]): SQL {
  if (!names.length) return sql`false`;
  const list = sql.join(
    names.map((n) => sql`${n}`),
    sql`, `
  );
  return sql`exists (select 1 from events ce where ce.visit_id = "visits"."id" and ce.site_id = "visits"."site_id" and ce.type = 'event' and ce.name in (${list}))`;
}

/** 전환된 방문 수 (visits 를 읽는 쿼리의 집계 칸) */
export function countConversions(names: string[]) {
  return sql<number>`count(*) filter (where ${convertedExpr(names)})`.mapWith(Number);
}
