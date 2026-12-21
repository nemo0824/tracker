/** 링크 관리 통합 테스트: 실제 마이그레이션을 적용한 메모리 PGlite 위에서 */
import {eq} from 'drizzle-orm';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {clicks, links, user, utmPresets} from '@/db/schema';
import {createTestDb, seedUser} from '@/test/db';

import {
  addCampaignChannels,
  createCampaignWithLinks,
  getCampaignDetail,
  getOverview,
  listCampaignSummaries,
  renameCampaign,
  setCampaignArchived,
  setLinkArchived,
  updateLinkDestination,
} from '../campaigns';
import {handleRedirect} from '../redirect/handler';
import {createRateLimiter} from '../redirect/rateLimit';
import {ensureSite} from '../sites';

import type {Db} from '@/db';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const KAKAO_SCRAP = 'Mozilla/5.0 (compatible; kakaotalk-scrap/1.0; +https://devtalk.kakao.com/)';
const NOW = new Date('2026-12-17T03:00:00Z');

let db: Db;
let close: () => Promise<void>;

beforeEach(async () => {
  ({db, close} = await createTestDb());
});
afterEach(async () => {
  await close();
});

async function makeCampaign(siteId: string, channels = 2) {
  const presets = await db.select().from(utmPresets).where(eq(utmPresets.siteId, siteId));
  const result = await createCampaignWithLinks(db, siteId, {
    name: '1편 출석 체크',
    destination: 'https://example.com/landing?ref=x',
    presetIds: presets.slice(0, channels).map((p) => p.id),
  });
  if (!result.ok) throw new Error('campaign');
  const rows = await db.select().from(links).where(eq(links.campaignId, result.campaignId));
  return {campaignId: result.campaignId, links: rows};
}

function request(code: string, init: {ua?: string; method?: string; ip?: string} = {}) {
  return new Request(`http://localhost/r/${code}`, {
    method: init.method ?? 'GET',
    headers: {'user-agent': init.ua ?? IPHONE, 'x-forwarded-for': init.ip ?? '203.0.113.7'},
  });
}

const open = (code: string, now = NOW, init: Parameters<typeof request>[1] = {}) =>
  handleRedirect(db, request(code, init), code, {
    salt: 'test',
    now,
    limiter: createRateLimiter({limit: 1000, windowMs: 60_000}),
  });

describe('사이트', () => {
  it('가입하면 사이트 1개와 기본 채널 5개, 다시 불러도 늘지 않는다', async () => {
    const site = await seedUser(db);
    const again = await ensureSite(db, 'user-1');
    expect(again.id).toBe(site.id);
    const presets = await db.select().from(utmPresets).where(eq(utmPresets.siteId, site.id));
    expect(presets).toHaveLength(5);
    expect(site.apiKey).toMatch(/^tk_/);
  });

  it('동시에 두 번 불러도 사이트는 1개', async () => {
    await db.insert(user).values({id: 'u2', name: 'u2', email: 'u2@example.com'});
    const [a, b] = await Promise.all([ensureSite(db, 'u2'), ensureSite(db, 'u2')]);
    expect(a.id).toBe(b.id);
  });
});

describe('캠페인 만들기', () => {
  it('채널 수만큼 링크가 생기고 UTM 이 채워진다', async () => {
    const site = await seedUser(db);
    const {links: rows} = await makeCampaign(site.id, 3);
    expect(rows).toHaveLength(3);
    expect(new Set(rows.map((r) => r.code)).size).toBe(3);
    expect(rows.every((r) => r.utmCampaign === '1편_출석_체크')).toBe(true);
  });

  it('남의 사이트 채널로는 만들 수 없다', async () => {
    const mine = await seedUser(db, 'me');
    const other = await seedUser(db, 'other');
    const otherPresets = await db.select().from(utmPresets).where(eq(utmPresets.siteId, other.id));
    const result = await createCampaignWithLinks(db, mine.id, {
      name: 'x',
      destination: 'https://example.com',
      presetIds: otherPresets.map((p) => p.id),
    });
    expect(result).toEqual({ok: false, reason: 'no-presets'});
  });
});

describe('/r/코드', () => {
  it('일반 접속: 302, 목적지에 UTM·tk_cid, 클릭 +1(고유)', async () => {
    const site = await seedUser(db);
    const {links: rows} = await makeCampaign(site.id);
    const link = rows[0]!;

    const res = await open(link.code);
    expect(res.status).toBe(302);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const location = new URL(res.headers.get('location')!);
    expect(location.origin + location.pathname).toBe('https://example.com/landing');
    expect(location.searchParams.get('ref')).toBe('x');
    expect(location.searchParams.get('utm_source')).toBe(link.utmSource);
    const [click] = await db.select().from(clicks).where(eq(clicks.linkId, link.id));
    expect(location.searchParams.get('tk_cid')).toBe(click!.clickId);
    expect(click).toMatchObject({isBot: false, isUnique: true, device: 'mobile'});
  });

  it('카톡 미리보기·HEAD 는 봇으로 기록되고 사람 클릭 수는 그대로', async () => {
    const site = await seedUser(db);
    const {campaignId, links: rows} = await makeCampaign(site.id);
    const code = rows[0]!.code;

    expect((await open(code, NOW, {ua: KAKAO_SCRAP})).status).toBe(302);
    expect((await open(code, NOW, {method: 'HEAD'})).status).toBe(302);

    const [summary] = await listCampaignSummaries(db, site.id, NOW);
    expect(summary).toMatchObject({
      id: campaignId,
      linkCount: 2,
      clicks: 0,
      uniqueClicks: 0,
      bots: 2,
    });
  });

  it('10분 안 재클릭은 클릭만 +1, 고유 클릭은 그대로. 10분이 넘으면 고유 +1', async () => {
    const site = await seedUser(db);
    const {links: rows} = await makeCampaign(site.id);
    const code = rows[0]!.code;

    await open(code, NOW);
    await open(code, new Date(NOW.getTime() + 9 * 60_000 + 59_000));
    await open(code, new Date(NOW.getTime() + 20 * 60_000 + 1000));
    // 다른 기기(IP)는 따로 센다
    await open(code, NOW, {ip: '198.51.100.9'});

    const [summary] = await listCampaignSummaries(db, site.id, NOW);
    expect(summary).toMatchObject({clicks: 4, uniqueClicks: 3});
  });

  it('보관한 링크도 계속 이동한다', async () => {
    const site = await seedUser(db);
    const {links: rows} = await makeCampaign(site.id);
    const link = rows[0]!;
    expect(await setLinkArchived(db, site.id, link.id, true)).toBe(true);
    expect((await open(link.code)).status).toBe(302);
  });

  it('없는 코드·형식이 틀린 코드는 404 이고 기록하지 않는다', async () => {
    await seedUser(db);
    expect((await open('ZZZZZZZ')).status).toBe(404);
    expect((await open('../etc')).status).toBe(404);
    expect(await db.select().from(clicks)).toHaveLength(0);
  });

  it('기록 제한(분당 60)을 넘어도 손님은 이동하고, 그 클릭만 기록하지 않는다', async () => {
    const site = await seedUser(db);
    const {links: rows} = await makeCampaign(site.id);
    const code = rows[0]!.code;
    const limiter = createRateLimiter({limit: 1, windowMs: 60_000});
    const hardLimiter = createRateLimiter({limit: 100, windowMs: 60_000});
    const go = () =>
      handleRedirect(db, request(code), code, {salt: 't', now: NOW, limiter, hardLimiter});
    const first = await go();
    const second = await go();
    expect(first.status).toBe(302);
    expect(second.status).toBe(302);
    const location = new URL(second.headers.get('location')!);
    expect(location.searchParams.get('utm_campaign')).toBeTruthy();
    // 기록이 없으니 클릭 ID 도 없다
    expect(location.searchParams.get('tk_cid')).toBeNull();
    expect(await db.select().from(clicks)).toHaveLength(1);
  });

  it('기록 제한 중에도 없는 코드는 404', async () => {
    await seedUser(db);
    const limiter = createRateLimiter({limit: 1, windowMs: 60_000});
    const go = () =>
      handleRedirect(db, request('ZZZZZZZ'), 'ZZZZZZZ', {salt: 't', now: NOW, limiter});
    await go();
    expect((await go()).status).toBe(404);
  });

  it('공격 수준(분당 600)을 넘으면 429 이고 기록하지 않는다', async () => {
    const site = await seedUser(db);
    const {links: rows} = await makeCampaign(site.id);
    const code = rows[0]!.code;
    const limiter = createRateLimiter({limit: 1000, windowMs: 60_000});
    const hardLimiter = createRateLimiter({limit: 1, windowMs: 60_000});
    const go = () =>
      handleRedirect(db, request(code), code, {salt: 't', now: NOW, limiter, hardLimiter});
    expect((await go()).status).toBe(302);
    const blocked = await go();
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('retry-after')).toBe('60');
    expect(await db.select().from(clicks)).toHaveLength(1);
  });
});

describe('권한', () => {
  it('남의 사이트 링크는 목적지 수정·보관이 안 된다', async () => {
    const mine = await seedUser(db, 'me');
    const other = await seedUser(db, 'other');
    const {links: rows} = await makeCampaign(other.id);
    const link = rows[0]!;
    expect(await updateLinkDestination(db, mine.id, link.id, 'https://evil.example')).toBe(false);
    expect(await setLinkArchived(db, mine.id, link.id, true)).toBe(false);
    const [after] = await db.select().from(links).where(eq(links.id, link.id));
    expect(after!.destinationUrl).toBe('https://example.com/landing?ref=x');
    expect(after!.archivedAt).toBeNull();
  });

  it('남의 캠페인 상세는 null', async () => {
    const mine = await seedUser(db, 'me');
    const other = await seedUser(db, 'other');
    const {campaignId} = await makeCampaign(other.id);
    expect(await getCampaignDetail(db, mine.id, campaignId, NOW)).toBeNull();
  });
});

describe('집계', () => {
  it('상세: 링크별 클릭과 한국 날짜별 추이 30일', async () => {
    const site = await seedUser(db);
    const {campaignId, links: rows} = await makeCampaign(site.id);
    const [a, b] = rows;
    // 한국 시간 12/17 00:30 (UTC 12/16 15:30) → 12/17 로 잡혀야 한다
    await open(a!.code, new Date('2026-12-16T15:30:00Z'));
    await open(b!.code, NOW);

    const detail = await getCampaignDetail(db, site.id, campaignId, NOW);
    expect(detail?.daily).toHaveLength(30);
    const today = detail!.daily.at(-1)!;
    expect(today.date).toBe('2026-12-17');
    expect(today.byLink[a!.id]).toBe(1);
    expect(today.byLink[b!.id]).toBe(1);
    expect(detail!.links.find((l) => l.id === a!.id)).toMatchObject({
      clicks: 1,
      uniqueClicks: 1,
      bots: 0,
    });
  });

  it('클릭이 없는 캠페인도 0으로 나온다', async () => {
    const site = await seedUser(db);
    const {campaignId} = await makeCampaign(site.id);
    const detail = await getCampaignDetail(db, site.id, campaignId, NOW);
    expect(detail!.links.every((l) => l.clicks === 0 && l.bots === 0)).toBe(true);
    const [summary] = await listCampaignSummaries(db, site.id, NOW);
    expect(summary!.daily).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  it('개요: 오늘·7일 사람 클릭, 활성 링크(보관 제외)', async () => {
    const site = await seedUser(db);
    const {links: rows} = await makeCampaign(site.id, 3);
    await open(rows[0]!.code, NOW);
    await open(rows[0]!.code, NOW, {ua: KAKAO_SCRAP});
    await setLinkArchived(db, site.id, rows[2]!.id, true);
    const overview = await getOverview(db, site.id, NOW);
    expect(overview).toMatchObject({today: 1, week: 1, weekUnique: 1, activeLinks: 2});
    expect(overview.series).toHaveLength(7);
  });
});

describe('캠페인 수정', () => {
  it('이름을 바꿔도 utm_campaign(slug)과 링크는 그대로다', async () => {
    const site = await seedUser(db);
    const {campaignId, links: rows} = await makeCampaign(site.id);
    const before = await getCampaignDetail(db, site.id, campaignId, NOW);
    expect(await renameCampaign(db, site.id, campaignId, '2편 새 이름')).toBe(true);
    const after = await getCampaignDetail(db, site.id, campaignId, NOW);
    expect(after!.name).toBe('2편 새 이름');
    expect(after!.slug).toBe(before!.slug);
    const location = new URL((await open(rows[0]!.code)).headers.get('location')!);
    expect(location.searchParams.get('utm_campaign')).toBe(before!.slug);
  });

  it('보관하면 목록에서 빠지고 보관함에 보이며, 링크는 계속 이동하고 활성 링크에서 빠진다', async () => {
    const site = await seedUser(db);
    const {campaignId, links: rows} = await makeCampaign(site.id);
    expect(await setCampaignArchived(db, site.id, campaignId, true)).toBe(true);

    expect(await listCampaignSummaries(db, site.id, NOW)).toHaveLength(0);
    const all = await listCampaignSummaries(db, site.id, NOW, {includeArchived: true});
    expect(all).toHaveLength(1);
    expect(all[0]!.archivedAt).not.toBeNull();
    expect((await getOverview(db, site.id, NOW)).activeLinks).toBe(0);

    const res = await open(rows[0]!.code);
    expect(res.status).toBe(302);
    expect(await db.select().from(clicks)).toHaveLength(1);

    expect(await setCampaignArchived(db, site.id, campaignId, false)).toBe(true);
    expect(await listCampaignSummaries(db, site.id, NOW)).toHaveLength(1);
  });

  it('채널 추가: 새 채널만 링크가 생기고 utm_campaign 은 같다', async () => {
    const site = await seedUser(db);
    const {campaignId, links: rows} = await makeCampaign(site.id, 2);
    const presets = await db.select().from(utmPresets).where(eq(utmPresets.siteId, site.id));
    const result = await addCampaignChannels(db, site.id, campaignId, {
      // 이미 있는 2개 + 새 1개 → 새 1개만
      presetIds: presets.slice(0, 3).map((p) => p.id),
      destination: 'https://example.com/landing',
    });
    expect(result).toEqual({ok: true, added: 1});
    const after = await db.select().from(links).where(eq(links.campaignId, campaignId));
    expect(after).toHaveLength(3);
    expect(new Set(after.map((l) => l.utmCampaign))).toEqual(new Set([rows[0]!.utmCampaign]));
  });

  it('채널 추가: 모두 이미 있으면 no-presets', async () => {
    const site = await seedUser(db);
    const {campaignId} = await makeCampaign(site.id, 2);
    const presets = await db.select().from(utmPresets).where(eq(utmPresets.siteId, site.id));
    const result = await addCampaignChannels(db, site.id, campaignId, {
      presetIds: presets.slice(0, 2).map((p) => p.id),
      destination: 'https://example.com/landing',
    });
    expect(result).toEqual({ok: false, reason: 'no-presets'});
  });

  it('남의 캠페인은 이름·보관·채널 추가가 안 된다', async () => {
    const mine = await seedUser(db, 'me');
    const other = await seedUser(db, 'other');
    const {campaignId} = await makeCampaign(other.id);
    const myPresets = await db.select().from(utmPresets).where(eq(utmPresets.siteId, mine.id));
    expect(await renameCampaign(db, mine.id, campaignId, '가로채기')).toBe(false);
    expect(await setCampaignArchived(db, mine.id, campaignId, true)).toBe(false);
    expect(
      await addCampaignChannels(db, mine.id, campaignId, {
        presetIds: myPresets.map((p) => p.id),
        destination: 'https://evil.example',
      })
    ).toEqual({ok: false, reason: 'not-found'});
    expect(await db.select().from(links).where(eq(links.campaignId, campaignId))).toHaveLength(2);
  });
});
