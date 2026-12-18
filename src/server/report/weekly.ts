/**
 * 정기 리포트: 주기(매일·매주·매월, report/period.ts)에 맞는 기간의 클릭·방문·전환과 캠페인 상위 5개를 글 한 덩이로.
 * Slack·텔레그램·메일 모두 그대로 보이게 꾸밈 없는 글자만 쓴다 (메일은 첫 줄이 제목).
 * 이름(weekly…)은 VM 타이머·경로(/api/cron/weekly-report)와 맞추려고 그대로 둔다
 */
import {and, eq, gte, inArray, isNotNull, lt, sql} from 'drizzle-orm';

import {campaigns, clicks, events, links, shareLinks, sites, user, visits} from '@/db/schema';

import {getConversionEvents} from '../funnel';

import {parseStoredSetting, sendReport} from './channels';
import {isReportDue, isReportFrequency, periodTitle, reportPeriod} from './period';

import type {SendDeps} from './channels';
import type {ReportFrequency} from './period';
import type {Db} from '@/db';

const TOP_CAMPAIGNS = 5;

export interface WeeklyNumbers {
  frequency: ReportFrequency;
  from: string;
  to: string;
  clicks: number;
  visits: number;
  conversions: number;
  campaigns: Array<{
    name: string;
    clicks: number;
    visits: number;
    conversions: number;
    /** 주인이 만들어 둔 공유 링크 토큰(없으면 null). 리포트를 받는 동료는 로그인 없이 이 주소로 본다 */
    shareToken: string | null;
  }>;
}

export async function weeklyNumbers(
  db: Db,
  siteId: string,
  now: Date,
  frequency: ReportFrequency = 'weekly'
): Promise<WeeklyNumbers> {
  const {from, to} = reportPeriod(frequency, now);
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

  // 공유 링크는 여기서 만들지 않는다 — 무엇을 밖에 보일지는 주인이 캠페인 화면에서 정한다
  const shareRows = await db
    .select({campaignId: shareLinks.campaignId, token: shareLinks.token})
    .from(shareLinks)
    .where(eq(shareLinks.siteId, siteId));

  const perCampaign = campaignRows
    .map((c) => ({
      name: c.name,
      shareToken: shareRows.find((r) => r.campaignId === c.id)?.token ?? null,
      clicks: clickRows.find((r) => r.campaignId === c.id)?.clicks ?? 0,
      visits: visitRows.find((r) => r.campaignId === c.id)?.visits ?? 0,
      conversions: conversionRows.find((r) => r.campaignId === c.id)?.conversions ?? 0,
    }))
    .filter((c) => c.clicks + c.visits > 0)
    .sort((a, b) => b.clicks - a.clicks || b.visits - a.visits);

  const sum = (key: 'clicks' | 'visits' | 'conversions') =>
    perCampaign.reduce((total, c) => total + c[key], 0);
  return {
    frequency,
    from,
    to,
    clicks: sum('clicks'),
    visits: sum('visits'),
    conversions: sum('conversions'),
    campaigns: perCampaign.slice(0, TOP_CAMPAIGNS),
  };
}

export function formatWeeklyReport(
  siteName: string,
  numbers: WeeklyNumbers,
  appUrl: string
): string {
  const lines = [
    `[Tracker] ${siteName} ${periodTitle(numbers.frequency, numbers.from, numbers.to)}`,
    `클릭 ${numbers.clicks} · 방문 ${numbers.visits} · 전환 ${numbers.conversions}`,
  ];
  if (numbers.campaigns.length) {
    lines.push('', `캠페인 상위 ${numbers.campaigns.length}`);
    for (const c of numbers.campaigns) {
      lines.push(`• ${c.name} — 클릭 ${c.clicks} · 방문 ${c.visits} · 전환 ${c.conversions}`);
      // 채널을 여럿이 보므로 로그인 없이 열리는 공유 링크를 캠페인 바로 아래에 붙인다
      if (c.shareToken) lines.push(`  보기: ${appUrl}/share/${c.shareToken}`);
    }
    if (numbers.campaigns.every((c) => !c.shareToken)) {
      lines.push(
        '',
        '캠페인 화면 → 공유에서 링크를 만들면 여기에 로그인 없이 보는 주소가 붙습니다.'
      );
    }
  } else {
    lines.push('', '이번 주는 클릭·방문이 없었습니다.');
  }
  lines.push('', `관리 화면(로그인 필요): ${appUrl}/campaigns`);
  return lines.join('\n');
}

export interface RunSummary {
  sent: number;
  failed: number;
  skipped: number;
}

/**
 * 예약 실행(매일 09:00)에서 부른다: 채널을 정한 사이트 중 주인이 승인 상태이고, 주기상 오늘 보낼 곳만.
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
      frequency: sites.reportFrequency,
      ownerEmail: user.email,
    })
    .from(sites)
    .innerJoin(user, eq(user.id, sites.ownerId))
    .where(and(isNotNull(sites.reportChannel), eq(user.status, 'active')));

  const summary: RunSummary = {sent: 0, failed: 0, skipped: 0};
  for (const row of rows) {
    const setting = parseStoredSetting(row.channel, row.config);
    const frequency = isReportFrequency(row.frequency) ? row.frequency : 'weekly';
    if (!setting || !isReportDue(frequency, row.lastSentAt, now)) {
      summary.skipped += 1;
      continue;
    }
    const text = formatWeeklyReport(
      row.name,
      await weeklyNumbers(db, row.id, now, frequency),
      appUrl
    );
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
