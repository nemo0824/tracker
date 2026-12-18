/**
 * 검증을 통과한 수집 요청을 저장한다. 한 트랜잭션 안에서, 몇 번을 다시 보내도 숫자가 같도록(멱등) 짠다.
 * - 이벤트는 eventId 로 중복 제거 → **실제로 새로 들어간 이벤트만** 방문 숫자에 더한다
 * - 숫자 증가는 SQL 안에서 (읽고 → JS 에서 더하고 → 쓰기를 하면 동시 요청에서 숫자가 빠진다)
 * - 방문의 시작 시각·유입은 처음 값만 남긴다
 */
import {and, eq, sql} from 'drizzle-orm';

import {accountLinks, clicks, events, links, visitors, visits} from '@/db/schema';

import {detectBrowser, detectDevice, detectOs} from '../redirect/userAgent';

import {
  ENGAGED_MIN_MS,
  ENGAGED_MIN_PAGEVIEWS,
  MAX_ENGAGEMENT_MS,
  isSafeAccountId,
  normalizeTime,
  sanitizePath,
} from './rules';

import type {CollectPayload, TouchPoint} from './rules';
import type {Db} from '@/db';

export interface StoreContext {
  siteId: string;
  userAgent: string;
  country: string | null;
  now: Date;
}

export interface StoreResult {
  /** 새로 저장된 이벤트 수 (중복은 빠진다) */
  inserted: number;
  newVisitor: boolean;
}

function cleanTouch(touch: TouchPoint, now: Date) {
  return {
    attribution: touch.attribution,
    referrerHost: touch.referrerHost?.toLowerCase(),
    landingPath: sanitizePath(touch.landingPath),
    at: normalizeTime(touch.at, now).getTime(),
  };
}

export async function storeCollect(
  db: Db,
  payload: CollectPayload,
  ctx: StoreContext
): Promise<StoreResult> {
  const {siteId, now} = ctx;
  const touch = cleanTouch(payload.session.touch, now);
  const firstTouch = payload.firstTouch ? cleanTouch(payload.firstTouch, now) : touch;
  const startedAt = normalizeTime(payload.session.startedAt, now);

  return db.transaction(async (tx) => {
    // 1) 방문자: 처음 보는 uid 면 만든다. 신규 여부는 클라이언트 표시가 아니라 "실제로 새로 생겼는가"로
    const createdVisitor = await tx
      .insert(visitors)
      .values({
        siteId,
        uid: payload.uid,
        firstSeenAt: startedAt,
        idPersistent: payload.idPersistent,
        firstTouch,
        country: ctx.country,
        device: detectDevice(ctx.userAgent),
        os: detectOs(ctx.userAgent),
        browser: detectBrowser(ctx.userAgent),
        language: payload.language || null,
      })
      .onConflictDoNothing()
      .returning({uid: visitors.uid});

    // 2) 클릭 연결: tk_cid → 클릭 → 링크. 그 링크가 이 사이트 것일 때만 (남의 클릭 ID 로 숫자 끌어오기 방지)
    let linkId: string | null = null;
    const clickId = touch.attribution.clickId;
    if (clickId) {
      const [clicked] = await tx
        .select({linkId: links.id})
        .from(clicks)
        .innerJoin(links, eq(clicks.linkId, links.id))
        .where(and(eq(clicks.clickId, clickId), eq(links.siteId, siteId)))
        .limit(1);
      linkId = clicked?.linkId ?? null;
    }

    // 3) 방문: 없으면 만든다 (session.isNew 와 무관 — 첫 요청이 유실됐을 수 있다). 있으면 건드리지 않는다
    await tx
      .insert(visits)
      .values({
        id: payload.session.id,
        siteId,
        uid: payload.uid,
        startedAt,
        lastActivityAt: startedAt,
        source: touch.attribution.source ?? null,
        medium: touch.attribution.medium ?? null,
        campaign: touch.attribution.campaign ?? null,
        content: touch.attribution.content ?? null,
        term: touch.attribution.term ?? null,
        referrerHost: touch.referrerHost ?? null,
        landingPath: touch.landingPath,
        clickId: linkId ? (clickId ?? null) : null,
        linkId,
        inApp: payload.inApp,
      })
      .onConflictDoNothing();

    // 4) 이벤트: eventId 가 이미 있으면 건너뛴다. 돌아온 행(=새로 들어간 것)만 센다
    const rows = payload.events.map((event) => ({
      eventId: event.eventId,
      siteId,
      visitId: payload.session.id,
      uid: payload.uid,
      type: event.type,
      name: event.type === 'event' ? event.name : null,
      path: sanitizePath(event.path),
      props: event.type === 'event' ? (event.props ?? null) : null,
      engagementMs:
        event.type === 'engagement' ? Math.min(event.engagementMs, MAX_ENGAGEMENT_MS) : null,
      scrollDepth: event.type === 'engagement' ? event.scrollDepth : null,
      occurredAt: normalizeTime(event.occurredAt, now),
    }));
    const inserted = await tx
      .insert(events)
      .values(rows)
      .onConflictDoNothing({target: events.eventId})
      .returning({
        type: events.type,
        engagementMs: events.engagementMs,
        occurredAt: events.occurredAt,
      });

    if (inserted.length > 0) {
      const pageviews = inserted.filter((e) => e.type === 'page_view').length;
      const engagement = inserted.reduce((sum, e) => sum + (e.engagementMs ?? 0), 0);
      const lastAt = new Date(Math.max(...inserted.map((e) => e.occurredAt.getTime())));
      // SET 오른쪽의 컬럼은 갱신 전 값이다. 다른 사이트·다른 사람의 방문 ID 를 재사용해도 건드리지 못하게 범위를 건다
      await tx
        .update(visits)
        .set({
          pageviews: sql`${visits.pageviews} + ${pageviews}`,
          engagementMs: sql`${visits.engagementMs} + ${engagement}`,
          lastActivityAt: sql`greatest(${visits.lastActivityAt}, ${lastAt.toISOString()}::timestamptz)`,
          engaged: sql`${visits.engaged} or (${visits.engagementMs} + ${engagement}) >= ${ENGAGED_MIN_MS} or (${visits.pageviews} + ${pageviews}) >= ${ENGAGED_MIN_PAGEVIEWS}`,
        })
        .where(
          and(
            eq(visits.id, payload.session.id),
            eq(visits.siteId, siteId),
            eq(visits.uid, payload.uid)
          )
        );
    }

    // 5) 계정 연결: identify 이벤트가 새로 들어왔고 계정 ID 가 안전할 때만
    if (
      payload.accountId &&
      isSafeAccountId(payload.accountId) &&
      inserted.some((e) => e.type === 'identify')
    ) {
      await tx
        .insert(accountLinks)
        .values({
          siteId,
          uid: payload.uid,
          accountId: payload.accountId,
          firstVisitId: payload.session.id,
          linkedAt: now,
        })
        .onConflictDoNothing();
    }

    return {
      inserted: inserted.length,
      newVisitor: createdVisitor.length > 0 && payload.idPersistent,
    };
  });
}
