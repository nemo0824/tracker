/**
 * 주간 리포트: 지난 7일(어제까지, 한국 날짜) 클릭·방문·전환과 캠페인 상위 5개를 글 한 덩이로.
 * Slack·텔레그램·메일 모두 그대로 보이게 꾸밈 없는 글자만 쓴다 (메일은 첫 줄이 제목)
 */
import {and, eq, gte, inArray, isNotNull, lt, sql} from 'drizzle-orm';

import {campaigns, clicks, events, links, sites, user, visits} from '@/db/schema';

import {lastKstDays} from '../campaigns';
import {getConversionEvents} from '../funnel';

import {parseStoredSetting, sendReport} from './channels';

import type {SendDeps} from './channels';
import type {Db} from '@/db';

const TOP_CAMPAIGNS = 5;
/** 같은 주에 두 번 보내지 않게: 마지막 발송 후 6일이 안 지났으면 건너뛴다 */
const RESEND_AFTER_MS = 6 * 24 * 60 * 60 * 1000;

export interface WeeklyNumbers {
  from: string;
  to: string;
  clicks: number;
  visits: number;
  conversions: number;
  campaigns: Array<{name: string; clicks: number; visits: number; conversions: number}>;
}

export async function weeklyNumbers(db: Db, siteId: string, now: Date): Promise<WeeklyNumbers> {
  const days = lastKstDays(now, 8).slice(0, 7);
  const from = days[0]!;
  const to = days.at(-1)!;
  const start = new Date(`${from}T00:00:00+09:00`);
  const end = new Date(new Date(`${to}T00:00:00+09:00`).getTime() + 24 * 60 * 60 * 1000);

  const clickRows = await db
    .select({
      campaignId: links.campaignId,
      clicks: sql<number>`count(*) filter (where ${clicks.isBot} = false)`.mapWith(Number),
    })
    .from(clicks)
    .innerJoin(links, eq(clicks.linkId, links.id))
    .where(and(eq(links.siteId, siteId), gte(clicks.occurredAt, start), lt(clicks.occurredAt, end)))
    .groupBy(links.campaignId);

  const inRange = and(
    eq(visits.siteId, siteId),
    isNotNull(visits.linkId),
    gte(visits.startedAt, start),
    lt(visits.startedAt, end)
  );
  const visitRows = await db
    .select({campaignId: links.campaignId, visits: sql<number>`count(*)`.mapWith(Number)})
    .from(visits)
    .innerJoin(links, eq(visits.linkId, links.id))
    .where(inRange)
    .groupBy(links.campaignId);

  const names = await getConversionEvents(db, siteId);
  const conversionRows = names.length
    ? await db
        .select({
          campaignId: links.campaignId,
          conversions: sql<number>`count(distinct ${visits.id})`.mapWith(Number),
        })
        .from(visits)
        .innerJoin(links, eq(visits.linkId, links.id))
        .innerJoin(events, and(eq(events.visitId, visits.id), eq(events.siteId, visits.siteId)))
        .where(and(inRange, eq(events.type, 'event'), inArray(events.name, names)))
        .groupBy(links.campaignId)
    : [];

  const campaignRows = await db
    .select({id: campaigns.id, name: campaigns.name})
    .from(campaigns)
    .where(eq(campaigns.siteId, siteId));

  const perCampaign = campaignRows
    .map((c) => ({
      name: c.name,
      clicks: clickRows.find((r) => r.campaignId === c.id)?.clicks ?? 0,
      visits: visitRows.find((r) => r.campaignId === c.id)?.visits ?? 0,
      conversions: conversionRows.find((r) => r.campaignId === c.id)?.conversions ?? 0,
    }))
    .filter((c) => c.clicks + c.visits > 0)
    .sort((a, b) => b.clicks - a.clicks || b.visits - a.visits);

  const sum = (key: 'clicks' | 'visits' | 'conversions') =>
    perCampaign.reduce((total, c) => total + c[key], 0);
  return {
    from,
    to,
    clicks: sum('clicks'),
    visits: sum('visits'),
    conversions: sum('conversions'),
    campaigns: perCampaign.slice(0, TOP_CAMPAIGNS),
  };
}

const short = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;

export function formatWeeklyReport(
  siteName: string,
  numbers: WeeklyNumbers,
  appUrl: string
): string {
  const lines = [
    `[Tracker] ${siteName} 주간 리포트 · ${short(numbers.from)} ~ ${short(numbers.to)}`,
    `클릭 ${numbers.clicks} · 방문 ${numbers.visits} · 전환 ${numbers.conversions}`,
  ];
  if (numbers.campaigns.length) {
    lines.push('', `캠페인 상위 ${numbers.campaigns.length}`);
    for (const c of numbers.campaigns) {
      lines.push(`• ${c.name} — 클릭 ${c.clicks} · 방문 ${c.visits} · 전환 ${c.conversions}`);
    }
  } else {
    lines.push('', '이번 주는 클릭·방문이 없었습니다.');
  }
  lines.push('', `자세히: ${appUrl}/campaigns`);
  return lines.join('\n');
}

export interface RunSummary {
  sent: number;
  failed: number;
  skipped: number;
}

/**
 * 예약 실행(주 1회)에서 부른다: 채널을 정한 사이트 중 주인이 승인 상태인 곳만.
 * 성공한 곳만 마지막 발송 시각을 남긴다(실패하면 다음 실행 때 다시 시도)
 */
export async function runWeeklyReports(
  db: Db,
  now: Date,
  appUrl: string,
  deps: Omit<SendDeps, 'recipient'> = {}
): Promise<RunSummary> {
  const rows = await db
    .select({
      id: sites.id,
      name: sites.name,
      channel: sites.reportChannel,
      config: sites.reportConfig,
      lastSentAt: sites.reportLastSentAt,
      ownerEmail: user.email,
    })
    .from(sites)
    .innerJoin(user, eq(user.id, sites.ownerId))
    .where(and(isNotNull(sites.reportChannel), eq(user.status, 'active')));

  const summary: RunSummary = {sent: 0, failed: 0, skipped: 0};
  for (const row of rows) {
    const setting = parseStoredSetting(row.channel, row.config);
    if (
      !setting ||
      (row.lastSentAt && now.getTime() - row.lastSentAt.getTime() < RESEND_AFTER_MS)
    ) {
      summary.skipped += 1;
      continue;
    }
    const text = formatWeeklyReport(row.name, await weeklyNumbers(db, row.id, now), appUrl);
    const result = await sendReport(setting, text, {...deps, recipient: row.ownerEmail});
    if (result.ok) {
      await db.update(sites).set({reportLastSentAt: now}).where(eq(sites.id, row.id));
      summary.sent += 1;
    } else {
      summary.failed += 1;
    }
  }
  return summary;
}
