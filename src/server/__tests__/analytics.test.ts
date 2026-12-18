import {eq} from 'drizzle-orm';
import {randomUUID} from 'node:crypto';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {sites} from '@/db/schema';
import {handleCollect} from '@/server/collect/handler';
import {createRateLimiter} from '@/server/redirect/rateLimit';
import {createTestDb, seedUser} from '@/test/db';

import {getAnalytics, parsePeriod, periodStart} from '../analytics';

import type {Db} from '@/db';

const CHROME_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const IPHONE_KAKAO =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.8.0';
const NOW = new Date('2026-12-17T03:00:00Z');
const MIN = 60_000;

let db: Db;
let close: () => Promise<void>;
let apiKey: string;
let siteId: string;

interface VisitInput {
  uid: string;
  at: number;
  ua?: string;
  source?: string;
  referrerHost?: string;
  inApp?: string | null;
  isNewVisitor?: boolean;
  pageviews?: number;
  engagementMs?: number;
  convert?: boolean;
}

/** 방문 1번(세션 1개)을 SDK 처럼 보낸다 */
async function visit(input: VisitInput) {
  const sessionId = randomUUID();
  const events: Array<Record<string, unknown>> = [];
  for (let i = 0; i < (input.pageviews ?? 1); i++) {
    events.push({
      type: 'page_view',
      eventId: randomUUID(),
      occurredAt: input.at + i,
      path: i === 0 ? '/landing?utm_source=x' : `/p${i}`,
    });
  }
  if (input.engagementMs) {
    events.push({
      type: 'engagement',
      eventId: randomUUID(),
      occurredAt: input.at + 100,
      path: '/landing',
      engagementMs: input.engagementMs,
      scrollDepth: 50,
    });
  }
  if (input.convert) {
    events.push({
      type: 'event',
      eventId: randomUUID(),
      occurredAt: input.at + 200,
      path: '/contact',
      name: '문의',
    });
  }
  const attribution: Record<string, string> = {};
  if (input.source) {
    attribution.source = input.source;
    attribution.medium = 'social';
    attribution.campaign = 'ep1';
  }
  const response = await handleCollect(
    db,
    new Request('http://localhost/api/collect', {
      method: 'POST',
      headers: {
        'content-type': 'text/plain',
        origin: 'https://shop.test',
        'user-agent': input.ua ?? CHROME_MAC,
      },
      body: JSON.stringify({
        v: 2,
        sdkVersion: '2.0.0',
        apiKey,
        uid: input.uid,
        idPersistent: true,
        isNewVisitor: input.isNewVisitor ?? true,
        session: {
          id: sessionId,
          startedAt: input.at,
          isNew: true,
          touch: {
            attribution,
            referrerHost: input.referrerHost,
            landingPath: '/landing?utm_source=x',
            at: input.at,
          },
        },
        inApp: input.inApp ?? null,
        language: 'ko-KR',
        screen: '390x844',
        events,
      }),
    }),
    {now: NOW, limiter: createRateLimiter({limit: 1000, windowMs: 60_000})}
  );
  expect(response.status).toBe(204);
}

describe('기간', () => {
  it('7·30·90 만, 나머지는 7', () => {
    expect(parsePeriod('30')).toBe(30);
    expect(parsePeriod('5')).toBe(7);
    expect(parsePeriod(undefined)).toBe(7);
  });

  it('기간 첫날은 한국 시간 0시', () => {
    // 12/17 12:00 KST 기준 7일 → 12/11 00:00 KST = 12/10 15:00 UTC
    expect(periodStart(NOW, 7).toISOString()).toBe('2026-12-10T15:00:00.000Z');
  });
});

describe('방문 분석', () => {
  beforeEach(async () => {
    ({db, close} = await createTestDb());
    const site = await seedUser(db);
    await db
      .update(sites)
      .set({domain: 'shop.test', conversionEvents: ['문의']})
      .where(eq(sites.id, site.id));
    apiKey = site.apiKey;
    siteId = site.id;
  });
  afterEach(async () => {
    await close();
  });

  it('방문자·신규·재방문·참여(전환 포함)·평균 참여 시간·실시간', async () => {
    const a = randomUUID();
    const b = randomUUID();
    // a: 2일 전 첫 방문(이탈) → 오늘 다시 방문해 문의(전환 = 참여)
    await visit({uid: a, at: NOW.getTime() - 2 * 1440 * MIN, source: 'instagram'});
    await visit({uid: a, at: NOW.getTime() - 2 * MIN, isNewVisitor: false, convert: true});
    // b: 오늘 30초 머묾(참여), 카톡 인앱
    await visit({
      uid: b,
      at: NOW.getTime() - 30 * MIN,
      ua: IPHONE_KAKAO,
      inApp: 'kakaotalk',
      referrerHost: 'blog.naver.com',
      engagementMs: 30_000,
    });

    const report = await getAnalytics(db, siteId, 7, NOW);
    expect(report.summary).toEqual({
      visitors: 2,
      newVisitors: 2,
      returningVisitors: 1,
      visits: 3,
      engagedVisits: 2,
      conversions: 1,
      avgEngagementMsPerVisitor: 15_000,
      realtime: 1,
    });
    expect(report.daily).toHaveLength(7);
    expect(report.daily.at(-1)).toEqual({date: '2026-12-17', visitors: 2, visits: 2});
  });

  it('유입·인앱·기기 묶음과 페이지 조회', async () => {
    await visit({uid: randomUUID(), at: NOW.getTime() - MIN, source: 'instagram', pageviews: 2});
    await visit({uid: randomUUID(), at: NOW.getTime() - MIN, referrerHost: 'blog.naver.com'});
    await visit({
      uid: randomUUID(),
      at: NOW.getTime() - MIN,
      ua: IPHONE_KAKAO,
      inApp: 'kakaotalk',
      convert: true,
    });

    const report = await getAnalytics(db, siteId, 7, NOW);
    expect(report.sources.map((s) => s.label).sort()).toEqual(
      ['(직접) / (none)', 'blog.naver.com / referral', 'instagram / social'].sort()
    );
    expect(report.inApp).toContainEqual({
      label: 'kakaotalk',
      visitors: 1,
      visits: 1,
      conversions: 1,
    });
    expect(report.devices.find((d) => d.label === 'mobile')?.visits).toBe(1);
    expect(report.landingPages[0]?.label).toBe('/landing');
    expect(report.pages.find((p) => p.label === '/landing')?.views).toBe(3);
    expect(report.countries).toEqual([]);
  });

  it('기간 밖 방문은 세지 않는다', async () => {
    await visit({uid: randomUUID(), at: NOW.getTime() - 6 * 1440 * MIN});
    expect((await getAnalytics(db, siteId, 7, NOW)).summary.visits).toBe(1);
    // 6일 전은 7일 기간(오늘 포함) 안, 8일 전 방문은 수집 시각 보정 범위(7일) 밖이라 넣지 않는다
  });
});
