/**
 * 같은 데이터를 읽는 화면들의 숫자가 서로 같은지: 캠페인 목록·캠페인 상세·방문 분석·전환 경로·정기 리포트.
 * 집계 규칙(server/metrics.ts)을 한 곳에서만 고치거나 따로 베껴 쓰면 여기서 깨진다
 */
import {eq} from 'drizzle-orm';
import {randomUUID} from 'node:crypto';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {campaigns, clicks, events, links, sites, visitors, visits} from '@/db/schema';
import {createTestDb, seedUser} from '@/test/db';

import {getAnalytics} from '../analytics';
import {getCampaignDetail, listCampaignSummaries} from '../campaigns';
import {getInsights} from '../insights';
import {weeklyNumbers} from '../report/weekly';

import type {Db} from '@/db';

const NOW = new Date('2026-12-17T03:00:00Z');
/** 어제(한국 시간) — 오늘을 빼는 주간 리포트와 오늘을 넣는 화면이 모두 담는 날 */
const YESTERDAY = new Date('2026-12-16T03:00:00Z');

let db: Db;
let close: () => Promise<void>;
let siteId: string;
let campaignId: string;
let linkId: string;

/** 방문 1개와 그 안의 이벤트들 */
async function addVisit(eventNames: string[]) {
  const visitId = randomUUID();
  const uid = randomUUID();
  await db
    .insert(visitors)
    .values({siteId, uid, firstSeenAt: YESTERDAY, idPersistent: true, device: 'mobile'});
  await db
    .insert(visits)
    .values({id: visitId, siteId, uid, startedAt: YESTERDAY, lastActivityAt: YESTERDAY, linkId});
  await db.insert(events).values(
    ['', ...eventNames].map((name) => ({
      eventId: randomUUID(),
      siteId,
      visitId,
      uid,
      type: name ? 'event' : 'page_view',
      name: name || null,
      path: '/',
      occurredAt: YESTERDAY,
    }))
  );
}

async function allNumbers() {
  const [summary] = await listCampaignSummaries(db, siteId, NOW);
  const detail = await getCampaignDetail(db, siteId, campaignId, NOW);
  const analytics = await getAnalytics(db, siteId, 7, NOW);
  const insights = await getInsights(db, siteId, 7, NOW);
  const report = await weeklyNumbers(db, siteId, NOW);
  return {
    clicks: [summary?.clicks, detail?.links[0]?.clicks, report.clicks],
    visits: [
      summary?.visits,
      detail?.links[0]?.visits,
      analytics.summary.visits,
      analytics.sources[0]?.visits,
      report.visits,
    ],
    conversions: [
      summary?.conversions,
      detail?.links[0]?.conversions,
      analytics.summary.conversions,
      analytics.sources[0]?.conversions,
      insights.conversions,
      report.conversions,
    ],
  };
}

beforeEach(async () => {
  ({db, close} = await createTestDb());
  siteId = (await seedUser(db)).id;
  const [campaign] = await db
    .insert(campaigns)
    .values({siteId, name: '1편', slug: '1편'})
    .returning({id: campaigns.id});
  campaignId = campaign!.id;
  const [link] = await db
    .insert(links)
    .values({
      siteId,
      campaignId,
      code: 'AAAAAAA',
      channel: '유튜브',
      destinationUrl: 'https://shop.test/',
      utmSource: 'youtube',
      utmMedium: 'video',
      utmCampaign: '1편',
    })
    .returning({id: links.id});
  linkId = link!.id;
  // 사람 클릭 3번(그중 1번은 10분 안 재클릭) + 봇 1번
  await db.insert(clicks).values(
    [
      {isBot: false, isUnique: true},
      {isBot: false, isUnique: true},
      {isBot: false, isUnique: false},
      {isBot: true, isUnique: false},
    ].map((kind) => ({
      ...kind,
      linkId,
      clickId: randomUUID(),
      visitorHash: 'hash',
      device: 'mobile',
      occurredAt: YESTERDAY,
    }))
  );
  await addVisit([]);
  await addVisit(['장바구니']);
  // 한 방문에서 전환 이벤트가 여러 번이어도 전환은 1
  await addVisit(['문의', '문의', '신청']);
  await addVisit(['신청']);
});
afterEach(async () => {
  await close();
});

describe('화면마다 같은 숫자', () => {
  it.each([
    {names: ['문의', '신청'], conversions: 2},
    {names: ['문의'], conversions: 1},
    {names: [], conversions: 0},
  ])('전환 이벤트가 $names 이면 모든 화면의 전환이 $conversions', async ({names, conversions}) => {
    await db.update(sites).set({conversionEvents: names}).where(eq(sites.id, siteId));

    const numbers = await allNumbers();
    expect(numbers.clicks).toEqual([3, 3, 3]);
    expect(numbers.visits).toEqual([4, 4, 4, 4, 4]);
    expect(numbers.conversions).toEqual(Array(6).fill(conversions));
  });
});
