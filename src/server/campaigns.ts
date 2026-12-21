/** 캠페인(홍보물)과 링크, 클릭 집계. 모든 함수는 siteId 로 범위를 좁힌다 (남의 데이터 접근 방지) */
import {and, desc, eq, gte, inArray, isNull, sql} from 'drizzle-orm';

import {campaigns, clicks, links, utmPresets} from '@/db/schema';

import {linkFunnels, sumFunnels} from './funnel';
import {generateCode, kstDate} from './redirect/clickRules';
import {toCampaignSlug} from './redirect/destination';

import type {Db} from '@/db';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_CODE_ATTEMPTS = 5;

/** 오늘을 포함한 최근 n일의 한국 날짜 (오래된 날부터) */
export function lastKstDays(now: Date, n: number): string[] {
  return Array.from({length: n}, (_, i) => kstDate(new Date(now.getTime() - (n - 1 - i) * DAY_MS)));
}

/** 한국 날짜 문자열 (SQL). 클릭 시각을 한국 시간으로 바꿔 날짜만 */
const kstDay = sql<string>`to_char(${clicks.occurredAt} at time zone 'Asia/Seoul', 'YYYY-MM-DD')`;
const humanClicks = sql<number>`count(*) filter (where ${clicks.isBot} = false)`.mapWith(Number);
const uniqueClicks =
  sql<number>`count(*) filter (where ${clicks.isBot} = false and ${clicks.isUnique})`.mapWith(
    Number
  );
const botClicks = sql<number>`count(*) filter (where ${clicks.isBot})`.mapWith(Number);

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type PresetRow = typeof utmPresets.$inferSelect;

/** 채널(프리셋)마다 짧은 링크 1개. 코드가 겹치면(unique) 새 코드로 다시 시도한다 */
async function insertLinksForPresets(
  tx: Tx,
  input: {
    siteId: string;
    campaignId: string;
    slug: string;
    destination: string;
    presets: PresetRow[];
  }
): Promise<void> {
  for (const preset of input.presets) {
    let created = false;
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS && !created; attempt++) {
      const rows = await tx
        .insert(links)
        .values({
          siteId: input.siteId,
          campaignId: input.campaignId,
          code: generateCode(),
          channel: preset.label,
          destinationUrl: input.destination,
          utmSource: preset.source,
          utmMedium: preset.medium,
          utmCampaign: input.slug,
        })
        .onConflictDoNothing({target: links.code})
        .returning({id: links.id});
      created = rows.length > 0;
    }
    if (!created) throw new Error('짧은 링크 코드를 만들지 못했습니다');
  }
}

export type CreateCampaignResult =
  {ok: true; campaignId: string; linkCount: number} | {ok: false; reason: 'no-presets'};

/** 이름 + 채널 체크 + 목적지 → 캠페인 1개와 채널마다 링크 1개 */
export async function createCampaignWithLinks(
  db: Db,
  siteId: string,
  input: {name: string; destination: string; presetIds: string[]; note?: string | null}
): Promise<CreateCampaignResult> {
  const presets = input.presetIds.length
    ? await db
        .select()
        .from(utmPresets)
        .where(and(eq(utmPresets.siteId, siteId), inArray(utmPresets.id, input.presetIds)))
    : [];
  if (!presets.length) return {ok: false, reason: 'no-presets'};

  const slug = toCampaignSlug(input.name);

  return db.transaction(async (tx) => {
    const [campaign] = await tx
      .insert(campaigns)
      .values({siteId, name: input.name, slug, note: input.note ?? null})
      .returning({id: campaigns.id});
    if (!campaign) throw new Error('캠페인을 만들지 못했습니다');

    await insertLinksForPresets(tx, {
      siteId,
      campaignId: campaign.id,
      slug,
      destination: input.destination,
      presets,
    });
    return {ok: true as const, campaignId: campaign.id, linkCount: presets.length};
  });
}

export interface CampaignSummary {
  id: string;
  name: string;
  slug: string;
  createdAt: Date;
  archivedAt: Date | null;
  linkCount: number;
  clicks: number;
  uniqueClicks: number;
  bots: number;
  /** 링크로 들어와 SDK 가 기록한 방문 (설치 전이면 0) */
  visits: number;
  /** 그중 전환 이벤트가 있었던 방문 */
  conversions: number;
  /** 최근 7일 날짜별 사람 클릭 (오래된 날부터) */
  daily: number[];
}

/** 기본은 보관하지 않은 캠페인만. includeArchived 면 보관한 것도 (목록의 「보관함 보기」·CSV) */
export async function listCampaignSummaries(
  db: Db,
  siteId: string,
  now: Date,
  options: {includeArchived?: boolean} = {}
): Promise<CampaignSummary[]> {
  const rows = await db
    .select({
      id: campaigns.id,
      name: campaigns.name,
      slug: campaigns.slug,
      createdAt: campaigns.createdAt,
      archivedAt: campaigns.archivedAt,
    })
    .from(campaigns)
    .where(
      options.includeArchived
        ? eq(campaigns.siteId, siteId)
        : and(eq(campaigns.siteId, siteId), isNull(campaigns.archivedAt))
    )
    .orderBy(desc(campaigns.createdAt));
  if (!rows.length) return [];

  // 상관 서브쿼리로 쓰면 drizzle 이 campaigns.id 를 표 이름 없이 "id" 로 내보내 links.id 로 읽힌다 → 따로 묶어 센다
  const linkCounts = await db
    .select({campaignId: links.campaignId, count: sql<number>`count(*)`.mapWith(Number)})
    .from(links)
    .where(eq(links.siteId, siteId))
    .groupBy(links.campaignId);

  const totals = await db
    .select({campaignId: links.campaignId, clicks: humanClicks, uniqueClicks, bots: botClicks})
    .from(clicks)
    .innerJoin(links, eq(clicks.linkId, links.id))
    .where(eq(links.siteId, siteId))
    .groupBy(links.campaignId);

  const days = lastKstDays(now, 7);
  const since = new Date(now.getTime() - 8 * DAY_MS);
  const daily = await db
    .select({campaignId: links.campaignId, day: kstDay, clicks: humanClicks})
    .from(clicks)
    .innerJoin(links, eq(clicks.linkId, links.id))
    .where(and(eq(links.siteId, siteId), gte(clicks.occurredAt, since)))
    .groupBy(links.campaignId, kstDay);

  const funnels = await linkFunnels(db, siteId);
  const linkIdsByCampaign = await db
    .select({id: links.id, campaignId: links.campaignId})
    .from(links)
    .where(eq(links.siteId, siteId));

  return rows.map((row) => {
    const total = totals.find((t) => t.campaignId === row.id);
    const funnel = sumFunnels(
      funnels,
      linkIdsByCampaign.filter((l) => l.campaignId === row.id).map((l) => l.id)
    );
    return {
      ...row,
      linkCount: linkCounts.find((l) => l.campaignId === row.id)?.count ?? 0,
      clicks: total?.clicks ?? 0,
      uniqueClicks: total?.uniqueClicks ?? 0,
      bots: total?.bots ?? 0,
      visits: funnel.visits,
      conversions: funnel.conversions,
      daily: days.map(
        (d) => daily.find((x) => x.campaignId === row.id && x.day === d)?.clicks ?? 0
      ),
    };
  });
}

export interface LinkStats {
  id: string;
  code: string;
  channel: string;
  destinationUrl: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  archivedAt: Date | null;
  clicks: number;
  uniqueClicks: number;
  bots: number;
  visits: number;
  conversions: number;
}

export interface CampaignDetail {
  id: string;
  name: string;
  slug: string;
  note: string | null;
  createdAt: Date;
  archivedAt: Date | null;
  links: LinkStats[];
  /** 최근 30일, 날짜별 링크별 사람 클릭 */
  daily: Array<{date: string; byLink: Record<string, number>}>;
}

export async function getCampaignDetail(
  db: Db,
  siteId: string,
  campaignId: string,
  now: Date
): Promise<CampaignDetail | null> {
  const [campaign] = await db
    .select()
    .from(campaigns)
    .where(and(eq(campaigns.id, campaignId), eq(campaigns.siteId, siteId)))
    .limit(1);
  if (!campaign) return null;

  const linkRows = await db
    .select({
      id: links.id,
      code: links.code,
      channel: links.channel,
      destinationUrl: links.destinationUrl,
      utmSource: links.utmSource,
      utmMedium: links.utmMedium,
      utmCampaign: links.utmCampaign,
      archivedAt: links.archivedAt,
      clicks: humanClicks,
      uniqueClicks,
      bots: botClicks,
    })
    .from(links)
    .leftJoin(clicks, eq(clicks.linkId, links.id))
    .where(eq(links.campaignId, campaign.id))
    .groupBy(links.id)
    .orderBy(links.createdAt);

  // left join 이라 클릭 없는 링크도 1행이 나오지만, is_bot 이 null 이라 filter 조건에 걸리지 않아 0으로 센다
  const funnels = await linkFunnels(db, siteId);
  const fixedLinks: LinkStats[] = linkRows.map((l) => ({
    ...l,
    visits: funnels.get(l.id)?.visits ?? 0,
    conversions: funnels.get(l.id)?.conversions ?? 0,
  }));

  const days = lastKstDays(now, 30);
  const since = new Date(now.getTime() - 31 * DAY_MS);
  const daily = await db
    .select({linkId: clicks.linkId, day: kstDay, clicks: humanClicks})
    .from(clicks)
    .innerJoin(links, eq(clicks.linkId, links.id))
    .where(and(eq(links.campaignId, campaign.id), gte(clicks.occurredAt, since)))
    .groupBy(clicks.linkId, kstDay);

  return {
    id: campaign.id,
    name: campaign.name,
    slug: campaign.slug,
    note: campaign.note,
    createdAt: campaign.createdAt,
    archivedAt: campaign.archivedAt,
    links: fixedLinks,
    daily: days.map((date) => ({
      date,
      byLink: Object.fromEntries(
        fixedLinks.map((l) => [
          l.id,
          daily.find((x) => x.linkId === l.id && x.day === date)?.clicks ?? 0,
        ])
      ),
    })),
  };
}

/** 링크가 내 사이트 것일 때만 바꾼다. 바뀐 행이 없으면 false */
export async function updateLinkDestination(
  db: Db,
  siteId: string,
  linkId: string,
  destination: string
): Promise<boolean> {
  const rows = await db
    .update(links)
    .set({destinationUrl: destination})
    .where(and(eq(links.id, linkId), eq(links.siteId, siteId)))
    .returning({id: links.id});
  return rows.length > 0;
}

export async function setLinkArchived(
  db: Db,
  siteId: string,
  linkId: string,
  archived: boolean
): Promise<boolean> {
  const rows = await db
    .update(links)
    .set({archivedAt: archived ? new Date() : null})
    .where(and(eq(links.id, linkId), eq(links.siteId, siteId)))
    .returning({id: links.id});
  return rows.length > 0;
}

export async function updateCampaignNote(
  db: Db,
  siteId: string,
  campaignId: string,
  note: string | null
): Promise<boolean> {
  const rows = await db
    .update(campaigns)
    .set({note})
    .where(and(eq(campaigns.id, campaignId), eq(campaigns.siteId, siteId)))
    .returning({id: campaigns.id});
  return rows.length > 0;
}

/**
 * 이름만 바꾼다. utm_campaign(slug)은 그대로 둔다:
 * 이미 뿌린 링크와 GA4 에 쌓인 집계가 옛 이름·새 이름으로 갈라지지 않게
 */
export async function renameCampaign(
  db: Db,
  siteId: string,
  campaignId: string,
  name: string
): Promise<boolean> {
  const rows = await db
    .update(campaigns)
    .set({name})
    .where(and(eq(campaigns.id, campaignId), eq(campaigns.siteId, siteId)))
    .returning({id: campaigns.id});
  return rows.length > 0;
}

/** 캠페인 보관·복원. 지우지 않으므로 링크는 보관해도 계속 이동한다 */
export async function setCampaignArchived(
  db: Db,
  siteId: string,
  campaignId: string,
  archived: boolean
): Promise<boolean> {
  const rows = await db
    .update(campaigns)
    .set({archivedAt: archived ? new Date() : null})
    .where(and(eq(campaigns.id, campaignId), eq(campaigns.siteId, siteId)))
    .returning({id: campaigns.id});
  return rows.length > 0;
}

export type AddChannelsResult =
  {ok: true; added: number} | {ok: false; reason: 'not-found' | 'no-presets'};

/**
 * 이미 있는 캠페인에 채널 추가. 그 캠페인에 이미 있는 채널(같은 source·medium)은 건너뛴다.
 * 새 링크의 utm_campaign 은 기존 링크와 같은 slug
 */
export async function addCampaignChannels(
  db: Db,
  siteId: string,
  campaignId: string,
  input: {presetIds: string[]; destination: string}
): Promise<AddChannelsResult> {
  const [campaign] = await db
    .select({id: campaigns.id, slug: campaigns.slug})
    .from(campaigns)
    .where(and(eq(campaigns.id, campaignId), eq(campaigns.siteId, siteId)))
    .limit(1);
  if (!campaign) return {ok: false, reason: 'not-found'};

  const presets = input.presetIds.length
    ? await db
        .select()
        .from(utmPresets)
        .where(and(eq(utmPresets.siteId, siteId), inArray(utmPresets.id, input.presetIds)))
    : [];
  const existing = await db
    .select({source: links.utmSource, medium: links.utmMedium})
    .from(links)
    .where(eq(links.campaignId, campaign.id));
  const has = new Set(existing.map((l) => `${l.source}/${l.medium}`));
  const fresh = presets.filter((p) => !has.has(`${p.source}/${p.medium}`));
  if (!fresh.length) return {ok: false, reason: 'no-presets'};

  await db.transaction((tx) =>
    insertLinksForPresets(tx, {
      siteId,
      campaignId: campaign.id,
      slug: campaign.slug,
      destination: input.destination,
      presets: fresh,
    })
  );
  return {ok: true, added: fresh.length};
}

/** 개요 숫자: 오늘·최근 7일 사람 클릭과 활성 링크 수 */
export async function getOverview(db: Db, siteId: string, now: Date) {
  const today = kstDate(now);
  const days = lastKstDays(now, 7);
  const since = new Date(now.getTime() - 8 * DAY_MS);
  const daily = await db
    .select({day: kstDay, clicks: humanClicks, uniqueClicks})
    .from(clicks)
    .innerJoin(links, eq(clicks.linkId, links.id))
    .where(and(eq(links.siteId, siteId), gte(clicks.occurredAt, since)))
    .groupBy(kstDay);
  const [linkCount] = await db
    .select({count: sql<number>`count(*)`.mapWith(Number)})
    .from(links)
    .innerJoin(campaigns, eq(links.campaignId, campaigns.id))
    .where(and(eq(links.siteId, siteId), isNull(links.archivedAt), isNull(campaigns.archivedAt)));

  const series = days.map((d) => daily.find((x) => x.day === d)?.clicks ?? 0);
  return {
    today: daily.find((x) => x.day === today)?.clicks ?? 0,
    week: series.reduce((a, b) => a + b, 0),
    weekUnique: days.reduce(
      (sum, d) => sum + (daily.find((x) => x.day === d)?.uniqueClicks ?? 0),
      0
    ),
    activeLinks: linkCount?.count ?? 0,
    series: days.map((date, i) => ({date, clicks: series[i] ?? 0})),
  };
}
