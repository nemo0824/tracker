import {eq} from 'drizzle-orm';
import {randomUUID} from 'node:crypto';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {accountLinks, events, links, sites, utmPresets, visitors, visits} from '@/db/schema';
import {createCampaignWithLinks, listCampaignSummaries} from '@/server/campaigns';
import {getInstallStatus, linkFunnels} from '@/server/funnel';
import {handleRedirect} from '@/server/redirect/handler';
import {createRateLimiter} from '@/server/redirect/rateLimit';
import {createTestDb, seedUser} from '@/test/db';

import {handleCollect} from '../handler';
import {normalizeTime, originAllowed, requestOrigin, sanitizePath} from '../rules';

import type {Db} from '@/db';

const CHROME =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const NOW = new Date('2026-12-17T03:00:00Z');

let db: Db;
let close: () => Promise<void>;
let apiKey: string;
let siteId: string;

beforeEach(async () => {
  ({db, close} = await createTestDb());
  const site = await seedUser(db);
  await db.update(sites).set({domain: 'shop.test'}).where(eq(sites.id, site.id));
  apiKey = site.apiKey;
  siteId = site.id;
});
afterEach(async () => {
  await close();
});

interface TestPayload {
  [key: string]: unknown;
  uid: string;
  session: {
    id: string;
    startedAt: number;
    isNew: boolean;
    touch: {
      attribution: Record<string, string>;
      referrerHost?: string;
      landingPath: string;
      at: number;
    };
  };
  events: Array<Record<string, unknown>>;
}

function payload(overrides: Record<string, unknown> = {}): TestPayload {
  const at = NOW.getTime() - 1000;
  return {
    v: 2,
    sdkVersion: '2.0.0',
    apiKey,
    uid: randomUUID(),
    idPersistent: true,
    isNewVisitor: true,
    session: {
      id: randomUUID(),
      startedAt: at,
      isNew: true,
      touch: {
        attribution: {source: 'instagram', medium: 'social', campaign: 'ep1'},
        referrerHost: 'l.instagram.com',
        landingPath: '/landing?utm_source=instagram&token=secret',
        at,
      },
    },
    inApp: null,
    language: 'ko-KR',
    screen: '390x844',
    events: [{type: 'page_view', eventId: randomUUID(), occurredAt: at, path: '/landing'}],
    ...overrides,
  };
}

function pageView(path = '/') {
  return {type: 'page_view', eventId: randomUUID(), occurredAt: NOW.getTime(), path};
}

function post(body: unknown, headers: Record<string, string> = {}) {
  return handleCollect(
    db,
    new Request('http://localhost/api/collect', {
      method: 'POST',
      headers: {
        'content-type': 'text/plain',
        origin: 'https://www.shop.test',
        'user-agent': CHROME,
        ...headers,
      },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    {now: NOW, limiter: createRateLimiter({limit: 1000, windowMs: 60_000})}
  );
}

async function visitRow(id: string) {
  const [row] = await db.select().from(visits).where(eq(visits.id, id));
  return row;
}

describe('규칙', () => {
  it('경로는 UTM·tk_cid 만 남긴다 (토큰·이메일 쿼리 제거)', () => {
    expect(sanitizePath('/a?utm_source=ig&token=x&email=a@b.c&tk_cid=c1')).toBe(
      '/a?utm_source=ig&tk_cid=c1'
    );
    expect(sanitizePath('https://evil.test/x')).toBe('/');
    expect(sanitizePath('/plain')).toBe('/plain');
  });

  it('도메인은 정확히 같거나 점 경계의 하위 도메인만', () => {
    expect(originAllowed('https://shop.test', 'shop.test')).toBe(true);
    expect(originAllowed('https://www.shop.test', 'shop.test')).toBe(true);
    expect(originAllowed('https://evilshop.test', 'shop.test')).toBe(false);
    expect(originAllowed('https://shop.test.evil.com', 'shop.test')).toBe(false);
    expect(originAllowed(null, 'shop.test')).toBe(false);
    expect(originAllowed('https://shop.test', null)).toBe(false);
  });

  it('Origin 이 없으면 Referer 의 출처를 쓴다', () => {
    expect(requestOrigin(new Headers({referer: 'https://shop.test/a?b=1'}))).toBe(
      'https://shop.test'
    );
    expect(requestOrigin(new Headers({}))).toBeNull();
  });

  it('기기 시계가 크게 틀린 시각은 서버 시각으로', () => {
    expect(normalizeTime(NOW.getTime() - 60_000, NOW).getTime()).toBe(NOW.getTime() - 60_000);
    expect(normalizeTime(NOW.getTime() + 60 * 60_000, NOW)).toEqual(NOW);
    expect(normalizeTime(0, NOW)).toEqual(NOW);
  });
});

describe('저장', () => {
  it('첫 요청: 방문자·방문·페이지 조회가 생기고, 경로의 다른 쿼리는 버린다', async () => {
    const body = payload();
    expect((await post(body)).status).toBe(204);

    expect(await visitRow(body.session.id)).toMatchObject({
      siteId,
      pageviews: 1,
      source: 'instagram',
      campaign: 'ep1',
      landingPath: '/landing?utm_source=instagram',
      engaged: false,
    });
    const [visitor] = await db.select().from(visitors).where(eq(visitors.uid, body.uid));
    expect(visitor).toMatchObject({device: 'desktop', os: 'macos', browser: 'chrome'});
  });

  it('같은 요청을 두 번 보내도 숫자가 그대로다 (멱등)', async () => {
    const body = payload();
    body.events.push({
      type: 'engagement',
      eventId: randomUUID(),
      occurredAt: NOW.getTime() - 500,
      path: '/landing',
      engagementMs: 4000,
      scrollDepth: 50,
    });
    await post(body);
    await post(body);

    const visit = await visitRow(body.session.id);
    expect(visit?.pageviews).toBe(1);
    expect(visit?.engagementMs).toBe(4000);
    expect(await db.select().from(events)).toHaveLength(2);
  });

  it('동시에 여러 요청이 와도 숫자가 빠지지 않는다', async () => {
    const base = payload();
    await Promise.all(Array.from({length: 5}, () => post({...base, events: [pageView()]})));
    expect((await visitRow(base.session.id))?.pageviews).toBe(5);
  });

  it('참여: 10초 이상이거나 2페이지 이상이면 참여 방문', async () => {
    const body = payload();
    await post(body);
    expect((await visitRow(body.session.id))?.engaged).toBe(false);
    await post({...body, events: [pageView('/2')]});
    expect((await visitRow(body.session.id))?.engaged).toBe(true);
  });

  it('짧은 링크 클릭 ID(tk_cid)로 들어오면 방문이 그 링크에 연결된다', async () => {
    const [preset] = await db.select().from(utmPresets).where(eq(utmPresets.siteId, siteId));
    const created = await createCampaignWithLinks(db, siteId, {
      name: '1편',
      destination: 'https://shop.test/landing',
      presetIds: [preset!.id],
    });
    if (!created.ok) throw new Error('campaign');
    const [link] = await db.select().from(links).where(eq(links.campaignId, created.campaignId));
    const redirect = await handleRedirect(
      db,
      new Request(`http://localhost/r/${link!.code}`, {headers: {'user-agent': CHROME}}),
      link!.code,
      {salt: 's'}
    );
    const clickId = new URL(redirect.headers.get('location')!).searchParams.get('tk_cid')!;

    const body = payload();
    body.session.touch.attribution.clickId = clickId;
    await post(body);
    expect((await visitRow(body.session.id))?.linkId).toBe(link!.id);
  });

  it('남의 사이트 클릭 ID 는 연결하지 않는다', async () => {
    const body = payload();
    body.session.touch.attribution.clickId = 'not-ours';
    await post(body);
    expect((await visitRow(body.session.id))?.linkId).toBeNull();
  });

  it('너무 긴 클릭 ID 가 와도 요청을 버리지 않는다 (방문은 남고 링크만 안 이어진다)', async () => {
    // SDK 는 tk_cid 를 200자까지 보낸다. 누가 주소를 손대 긴 값이 들어와도 그 방문 전체를 잃으면 안 된다
    const long = 'x'.repeat(200);
    const body = payload();
    body.session.touch.attribution.clickId = long;
    body.firstTouch = {...body.session.touch, attribution: {clickId: long}};
    expect((await post(body)).status).toBe(204);
    const row = await visitRow(body.session.id);
    expect(row?.linkId).toBeNull();
    expect(row?.clickId).toBeNull();
  });

  it('identify: 계정을 묶되 이메일 모양 계정 ID 는 저장하지 않는다', async () => {
    const identify = () => ({
      type: 'identify',
      eventId: randomUUID(),
      occurredAt: NOW.getTime(),
      path: '/signup',
    });
    await post(payload({accountId: 'acct_1', events: [identify()]}));
    await post(payload({accountId: 'someone@example.com', events: [identify()]}));
    const linked = await db.select().from(accountLinks);
    expect(linked.map((l) => l.accountId)).toEqual(['acct_1']);
  });
});

describe('거부', () => {
  it('없는 키·승인 대기 회원의 키는 403 (같은 답)', async () => {
    expect((await post(payload({apiKey: 'tk_nope'}))).status).toBe(403);
    const pending = await seedUser(db, 'user-2', 'pending');
    await db.update(sites).set({domain: 'shop.test'}).where(eq(sites.id, pending.id));
    const res = await post(payload({apiKey: pending.apiKey}));
    expect(res.status).toBe(403);
    expect(await res.text()).toBe('API 키를 확인하세요.');
  });

  it('등록하지 않은 도메인·Origin 없음·도메인 미등록 사이트는 403', async () => {
    expect((await post(payload(), {origin: 'https://evil.test'})).status).toBe(403);
    expect((await post(payload(), {origin: ''})).status).toBe(403);
    await db.update(sites).set({domain: null}).where(eq(sites.id, siteId));
    expect((await post(payload())).status).toBe(403);
    expect(await db.select().from(visits)).toHaveLength(0);
  });

  it('형식이 틀리거나 옛 버전이면 400, 너무 크면 413', async () => {
    expect((await post('not json')).status).toBe(400);
    expect((await post(payload({v: 1}))).status).toBe(400);
    expect((await post(payload({uid: 'not-a-uuid'}))).status).toBe(400);
    expect((await post(payload({events: []}))).status).toBe(400);
    expect((await post('x'.repeat(40_000))).status).toBe(413);
  });

  it('봇은 저장하지 않고 204', async () => {
    const res = await post(payload(), {'user-agent': 'facebookexternalhit/1.1'});
    expect(res.status).toBe(204);
    expect(await db.select().from(visits)).toHaveLength(0);
  });

  it('요청이 너무 많으면 429', async () => {
    const limiter = createRateLimiter({limit: 1, windowMs: 60_000});
    const send = () =>
      handleCollect(
        db,
        new Request('http://localhost/api/collect', {
          method: 'POST',
          headers: {origin: 'https://shop.test', 'user-agent': CHROME},
          body: JSON.stringify(payload()),
        }),
        {now: NOW, limiter}
      );
    expect((await send()).status).toBe(204);
    expect((await send()).status).toBe(429);
  });
});

describe('깔때기: 방문·전환은 읽을 때 계산', () => {
  /** 캠페인 1개(채널 1개) → 짧은 링크 클릭 → 그 클릭 ID 를 단 payload */
  async function clickedPayload() {
    const [preset] = await db.select().from(utmPresets).where(eq(utmPresets.siteId, siteId));
    const created = await createCampaignWithLinks(db, siteId, {
      name: '깔때기',
      destination: 'https://shop.test/landing',
      presetIds: [preset!.id],
    });
    if (!created.ok) throw new Error('campaign');
    const [link] = await db.select().from(links).where(eq(links.campaignId, created.campaignId));
    const redirect = await handleRedirect(
      db,
      new Request(`http://localhost/r/${link!.code}`, {headers: {'user-agent': CHROME}}),
      link!.code,
      {salt: 's'}
    );
    const clickId = new URL(redirect.headers.get('location')!).searchParams.get('tk_cid')!;
    const make = () => {
      const body = payload();
      body.session.touch.attribution.clickId = clickId;
      return body;
    };
    return {campaignId: created.campaignId, linkId: link!.id, make};
  }

  const custom = (name: string) => ({
    type: 'event',
    eventId: randomUUID(),
    occurredAt: NOW.getTime(),
    path: '/contact',
    name,
  });

  it('설정에 지정한 이름만 전환, 한 방문에 여러 번이어도 1', async () => {
    const {linkId, make} = await clickedPayload();
    await db
      .update(sites)
      .set({conversionEvents: ['문의']})
      .where(eq(sites.id, siteId));

    const converted = make();
    converted.events.push(custom('문의'), custom('문의'));
    await post(converted);
    const scrolled = make();
    scrolled.events.push(custom('스크롤'));
    await post(scrolled);

    const funnel = (await linkFunnels(db, siteId)).get(linkId);
    expect(funnel).toEqual({visits: 2, conversions: 1});
  });

  it('전환 목록을 바꾸면 지난 숫자도 새 기준으로 다시 계산된다', async () => {
    const {linkId, make} = await clickedPayload();
    const body = make();
    body.events.push(custom('신청'));
    await post(body);

    expect((await linkFunnels(db, siteId)).get(linkId)?.conversions).toBe(0);
    await db
      .update(sites)
      .set({conversionEvents: ['신청']})
      .where(eq(sites.id, siteId));
    expect((await linkFunnels(db, siteId)).get(linkId)?.conversions).toBe(1);
  });

  it('캠페인 요약에 방문·전환이 합쳐져 나온다', async () => {
    const {campaignId, make} = await clickedPayload();
    await db
      .update(sites)
      .set({conversionEvents: ['문의']})
      .where(eq(sites.id, siteId));
    const body = make();
    body.events.push(custom('문의'));
    await post(body);
    await post(make());

    const [summary] = await listCampaignSummaries(db, siteId, NOW);
    expect(summary?.id).toBe(campaignId);
    expect({visits: summary?.visits, conversions: summary?.conversions}).toEqual({
      visits: 2,
      conversions: 1,
    });
  });

  it('설치 확인: 받은 적 없으면 null, 받으면 마지막 시각', async () => {
    expect((await getInstallStatus(db, siteId, NOW)).lastReceivedAt).toBeNull();
    await post(payload());
    const status = await getInstallStatus(db, siteId, NOW);
    expect(status.lastReceivedAt).not.toBeNull();
    expect(status.visits24h).toBe(1);
  });
});
