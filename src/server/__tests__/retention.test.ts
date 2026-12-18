import {eq} from 'drizzle-orm';
import {randomUUID} from 'node:crypto';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {
  accountLinks,
  clicks,
  events,
  links,
  session,
  utmPresets,
  visitors,
  visits,
} from '@/db/schema';
import {createTestDb, seedUser} from '@/test/db';

import {createCampaignWithLinks} from '../campaigns';
import {purgeExpiredData, retentionCutoff, retentionMonths} from '../retention';

import type {Db} from '@/db';

const NOW = new Date('2026-12-17T03:00:00Z');
const OLD = new Date('2025-09-01T00:00:00Z'); // 15개월 전 → 지움
const RECENT = new Date('2026-06-01T00:00:00Z'); // 6개월 전 → 남김

describe('보관 기간 계산', () => {
  it('RETENTION_MONTHS 는 1~120 정수만, 아니면 14', () => {
    expect(retentionMonths(undefined)).toBe(14);
    expect(retentionMonths('6')).toBe(6);
    expect(retentionMonths('0')).toBe(14);
    expect(retentionMonths('1.5')).toBe(14);
    expect(retentionMonths('abc')).toBe(14);
    expect(retentionMonths('999')).toBe(14);
  });

  it('기준 시각은 달력으로 N개월 전', () => {
    expect(retentionCutoff(NOW, 14).toISOString()).toBe('2025-10-17T03:00:00.000Z');
  });
});

describe('보관 기간 지난 기록 지우기', () => {
  let db: Db;
  let close: () => Promise<void>;
  let siteId: string;
  let linkId: string;

  beforeEach(async () => {
    ({db, close} = await createTestDb());
    siteId = (await seedUser(db)).id;
    const [preset] = await db.select().from(utmPresets).where(eq(utmPresets.siteId, siteId));
    const created = await createCampaignWithLinks(db, siteId, {
      name: '1편',
      destination: 'https://shop.test/',
      presetIds: [preset!.id],
    });
    if (!created.ok) throw new Error('campaign');
    const [link] = await db.select().from(links).where(eq(links.campaignId, created.campaignId));
    linkId = link!.id;
  });
  afterEach(async () => {
    await close();
  });

  async function addVisitor(uid: string, firstSeenAt: Date) {
    await db.insert(visitors).values({siteId, uid, firstSeenAt, idPersistent: true});
  }

  async function addVisit(uid: string, at: Date) {
    const id = randomUUID();
    await db.insert(visits).values({id, siteId, uid, startedAt: at, lastActivityAt: at});
    await db.insert(events).values({
      eventId: randomUUID(),
      siteId,
      visitId: id,
      uid,
      type: 'page_view',
      path: '/',
      occurredAt: at,
    });
    return id;
  }

  async function addClick(at: Date) {
    await db.insert(clicks).values({
      linkId,
      occurredAt: at,
      clickId: randomUUID(),
      visitorHash: 'h',
      isBot: false,
      isUnique: true,
      device: 'mobile',
    });
  }

  it('오래된 방문·이벤트·클릭만 지우고, 최근 것은 남긴다', async () => {
    const gone = randomUUID(); // 15개월 전에 한 번 오고 끝
    const back = randomUUID(); // 15개월 전에 왔다가 6개월 전에도 옴
    await addVisitor(gone, OLD);
    await addVisitor(back, OLD);
    await addVisit(gone, OLD);
    await addVisit(back, OLD);
    const keptVisit = await addVisit(back, RECENT);
    await addClick(OLD);
    await addClick(RECENT);
    await db.insert(accountLinks).values([
      {siteId, uid: gone, accountId: 'acct-1', linkedAt: OLD},
      {siteId, uid: back, accountId: 'acct-2', linkedAt: OLD},
    ]);

    const result = await purgeExpiredData(db, NOW, 14);
    expect(result).toMatchObject({
      visits: 2,
      events: 2,
      clicks: 1,
      visitors: 1,
      accountLinks: 1,
    });

    const leftVisits = await db.select({id: visits.id}).from(visits);
    expect(leftVisits).toEqual([{id: keptVisit}]);
    expect(await db.select({id: events.id}).from(events)).toHaveLength(1);
    expect(await db.select({id: clicks.id}).from(clicks)).toHaveLength(1);
    // 최근에도 온 사람은 처음 본 날이 오래됐어도 남는다 (재방문 판정 유지)
    expect((await db.select({uid: visitors.uid}).from(visitors)).map((v) => v.uid)).toEqual([back]);
    expect(
      (await db.select({accountId: accountLinks.accountId}).from(accountLinks)).map(
        (row) => row.accountId
      )
    ).toEqual(['acct-2']);
  });

  it('2000줄 넘게 있어도 나눠서 모두 지운다', async () => {
    const rows = Array.from({length: 2500}, () => ({
      linkId,
      occurredAt: OLD,
      clickId: randomUUID(),
      visitorHash: 'h',
      isBot: false,
      isUnique: true,
      device: 'mobile',
    }));
    await db.insert(clicks).values(rows);
    const result = await purgeExpiredData(db, NOW, 14);
    expect(result.clicks).toBe(2500);
    expect(await db.select({id: clicks.id}).from(clicks)).toHaveLength(0);
  });

  it('만료된 로그인 세션만 치운다', async () => {
    await db.insert(session).values([
      {
        id: 's-old',
        token: 't-old',
        userId: 'user-1',
        expiresAt: new Date('2026-12-01T00:00:00Z'),
        createdAt: OLD,
        updatedAt: OLD,
      },
      {
        id: 's-live',
        token: 't-live',
        userId: 'user-1',
        expiresAt: new Date('2026-12-30T00:00:00Z'),
        createdAt: RECENT,
        updatedAt: RECENT,
      },
    ]);
    const result = await purgeExpiredData(db, NOW, 14);
    expect(result.sessions).toBe(1);
    expect((await db.select({id: session.id}).from(session)).map((s) => s.id)).toEqual(['s-live']);
  });

  it('지울 게 없으면 모두 0, 사이트·캠페인·링크는 그대로', async () => {
    const result = await purgeExpiredData(db, NOW, 14);
    expect(result).toMatchObject({visits: 0, events: 0, clicks: 0, visitors: 0});
    expect(await db.select({id: links.id}).from(links)).toHaveLength(1);
  });
});
