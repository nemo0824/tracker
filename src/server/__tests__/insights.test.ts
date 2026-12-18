import {eq} from 'drizzle-orm';
import {randomUUID} from 'node:crypto';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {sites} from '@/db/schema';
import {handleCollect} from '@/server/collect/handler';
import {createRateLimiter} from '@/server/redirect/rateLimit';
import {createTestDb, seedUser} from '@/test/db';

import {getAnalytics} from '../analytics';
import {getInsights} from '../insights';

import type {Db} from '@/db';

const CHROME_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const NOW = new Date('2026-12-17T03:00:00Z');
const DAY = 86_400_000;

let db: Db;
let close: () => Promise<void>;
let apiKey: string;
let siteId: string;

interface Touch {
  source?: string;
  medium?: string;
  content?: string;
  term?: string;
  referrerHost?: string;
  at: number;
}

/** SDK 가 보내는 요청 1번 (방문 1개) */
async function send(input: {
  uid: string;
  touch: Touch;
  firstTouch?: Touch;
  events: Array<Record<string, unknown>>;
  accountId?: string;
  language?: string;
}) {
  const toTouch = (t: Touch) => ({
    attribution: {
      ...(t.source ? {source: t.source, medium: t.medium ?? 'social'} : {}),
      ...(t.content ? {content: t.content} : {}),
      ...(t.term ? {term: t.term} : {}),
    },
    referrerHost: t.referrerHost,
    landingPath: '/landing',
    at: t.at,
  });
  const response = await handleCollect(
    db,
    new Request('http://localhost/api/collect', {
      method: 'POST',
      headers: {
        'content-type': 'text/plain',
        origin: 'https://shop.test',
        'user-agent': CHROME_MAC,
      },
      body: JSON.stringify({
        v: 2,
        sdkVersion: '2.0.0',
        apiKey,
        uid: input.uid,
        idPersistent: true,
        isNewVisitor: true,
        ...(input.accountId ? {accountId: input.accountId} : {}),
        session: {
          id: randomUUID(),
          startedAt: input.touch.at,
          isNew: true,
          touch: toTouch(input.touch),
        },
        ...(input.firstTouch ? {firstTouch: toTouch(input.firstTouch)} : {}),
        inApp: null,
        language: input.language ?? 'ko-KR',
        screen: '390x844',
        events: input.events.map((e, i) => ({
          eventId: randomUUID(),
          occurredAt: input.touch.at + i,
          path: '/landing',
          ...e,
        })),
      }),
    }),
    {now: NOW, limiter: createRateLimiter({limit: 1000, windowMs: 60_000})}
  );
  expect(response.status).toBe(204);
}

const pageView = {type: 'page_view'};
const inquiry = (props?: Record<string, string>) => ({
  type: 'event',
  name: '문의',
  path: '/contact',
  ...(props ? {props} : {}),
});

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

describe('전환 경로 (처음 유입 vs 마지막 유입)', () => {
  it('유튜브로 처음 왔다가 5일 뒤 검색으로 와서 문의 → 마지막=검색, 처음=유튜브, 1~7일', async () => {
    const uid = randomUUID();
    const firstAt = NOW.getTime() - 5 * DAY;
    // 첫 방문: 유튜브, 전환 없음
    await send({
      uid,
      touch: {source: 'youtube', medium: 'video', at: firstAt},
      events: [pageView],
    });
    // 5일 뒤: 검색으로 와서 문의 (SDK 는 첫 유입을 기억해 같이 보낸다)
    await send({
      uid,
      touch: {referrerHost: 'www.google.com', at: NOW.getTime() - 60_000},
      firstTouch: {source: 'youtube', medium: 'video', at: firstAt},
      events: [pageView, inquiry({plan: 'pro'})],
    });
    // 다른 사람: 인스타로 와서 바로 문의
    await send({
      uid: randomUUID(),
      touch: {source: 'instagram', medium: 'social', at: NOW.getTime() - 120_000},
      events: [pageView, inquiry({plan: 'pro'})],
    });

    const insights = await getInsights(db, siteId, 7, NOW);
    expect(insights.conversions).toBe(2);
    expect(insights.crossChannel).toBe(1);
    expect(insights.paths).toEqual(
      expect.arrayContaining([
        {label: 'www.google.com / referral', lastTouch: 1, firstTouch: 0},
        {label: 'youtube / video', lastTouch: 0, firstTouch: 1},
        {label: 'instagram / social', lastTouch: 1, firstTouch: 1},
      ])
    );
    expect(insights.timeToConvert).toEqual({
      sameDay: 1,
      within7Days: 1,
      within30Days: 0,
      over30Days: 0,
    });
    // 이벤트 표: 문의 2번·2명·전환, 자주 나온 속성
    expect(insights.events).toEqual([
      {name: '문의', count: 2, visitors: 2, isConversion: true, topProps: ['plan=pro (2)']},
    ]);
  });

  it('전환 이벤트를 지정하지 않았으면 전환 경로는 비고, 이벤트 표는 전환 아님으로', async () => {
    await db.update(sites).set({conversionEvents: []}).where(eq(sites.id, siteId));
    await send({
      uid: randomUUID(),
      touch: {source: 'youtube', at: NOW.getTime() - 60_000},
      events: [pageView, inquiry()],
    });
    const insights = await getInsights(db, siteId, 7, NOW);
    expect(insights.conversions).toBe(0);
    expect(insights.paths).toEqual([]);
    expect(insights.events[0]).toMatchObject({name: '문의', isConversion: false, topProps: []});
  });
});

describe('이벤트 속성값', () => {
  it('값이 매번 다른 이벤트가 많아도 다른 이벤트의 속성이 밀려나지 않는다 (이름마다 상위 3개)', async () => {
    const at = NOW.getTime() - 60_000;
    // 시끄러운 이벤트: 200번, 매번 다른 id (요청 1번에 최대 50개라 4번에 나눔)
    for (let batch = 0; batch < 4; batch += 1) {
      await send({
        uid: randomUUID(),
        touch: {source: 'youtube', at},
        events: Array.from({length: 50}, (_, i) => ({
          type: 'event',
          name: '상품_보기',
          props: {id: `p${batch * 50 + i}`},
        })),
      });
    }
    // 조용한 이벤트: 1번
    await send({
      uid: randomUUID(),
      touch: {source: 'youtube', at},
      events: [inquiry({plan: 'basic'})],
    });
    const insights = await getInsights(db, siteId, 7, NOW);
    const noisy = insights.events.find((e) => e.name === '상품_보기');
    const quiet = insights.events.find((e) => e.name === '문의');
    expect(noisy?.count).toBe(200);
    expect(noisy?.topProps).toHaveLength(3);
    expect(quiet?.topProps).toEqual(['plan=basic (1)']);
  });
});

describe('페이지별 읽은 정도', () => {
  it('한 방문 안의 여러 참여 기록은 시간 합·스크롤 최대로 묶고, 페이지별 평균', async () => {
    const at = NOW.getTime() - 60_000;
    // 방문 A: /landing 에서 두 번 나눠 보냄(10초+5초, 스크롤 40 → 90)
    await send({
      uid: randomUUID(),
      touch: {source: 'youtube', at},
      events: [
        pageView,
        {type: 'engagement', engagementMs: 10_000, scrollDepth: 40},
        {type: 'engagement', engagementMs: 5_000, scrollDepth: 90},
      ],
    });
    // 방문 B: /landing 5초, 스크롤 30
    await send({
      uid: randomUUID(),
      touch: {source: 'youtube', at},
      events: [pageView, {type: 'engagement', engagementMs: 5_000, scrollDepth: 30}],
    });
    const insights = await getInsights(db, siteId, 7, NOW);
    expect(insights.pages).toEqual([
      // (15초 + 5초) / 2, (90 + 30) / 2
      {label: '/landing', visits: 2, avgEngagementMs: 10_000, avgScrollDepth: 60},
    ]);
  });
});

describe('로그인 사용자·소재·검색어·언어', () => {
  it('identify 로 연결된 계정 수, utm_content·term·언어 묶음', async () => {
    const at = NOW.getTime() - 60_000;
    await send({
      uid: randomUUID(),
      accountId: 'member-1',
      touch: {source: 'google', medium: 'cpc', content: 'banner_a', term: '출석체크', at},
      events: [pageView, {type: 'identify'}],
      language: 'ko-KR',
    });
    await send({
      uid: randomUUID(),
      touch: {source: 'google', medium: 'cpc', content: 'banner_b', at},
      events: [pageView],
      language: 'en-US',
    });
    const insights = await getInsights(db, siteId, 7, NOW);
    expect(insights.loggedInAccounts).toBe(1);

    const report = await getAnalytics(db, siteId, 7, NOW);
    expect(report.contents.map((r) => r.label).sort()).toEqual(['banner_a', 'banner_b']);
    expect(report.terms).toEqual([{label: '출석체크', visitors: 1, visits: 1, conversions: 0}]);
    expect(report.languages.map((r) => r.label).sort()).toEqual(['en', 'ko']);
  });
});
