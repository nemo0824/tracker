import {Alert, Card, CardContent, CardHeader, CardTitle, PageHeader} from '@nemo0824/ui';
import Link from 'next/link';

import {BreakdownCard} from '@/components/analytics/BreakdownCard';
import {ConversionPathsCard} from '@/components/analytics/ConversionPathsCard';
import {PeriodPicker} from '@/components/analytics/PeriodPicker';
import {VisitsChart} from '@/components/analytics/VisitsChart';
import {StatCard} from '@/components/campaigns/StatCard';
import {getDb} from '@/db';
import {displayLabel, formatDuration, formatRate} from '@/lib/labels';
import {getAnalytics, parsePeriod} from '@/server/analytics';
import {getInstallStatus} from '@/server/funnel';
import {getInsights} from '@/server/insights';
import {retentionMonths} from '@/server/retention';
import {requireSite} from '@/server/session';

import type {BreakdownRow} from '@/server/analytics';

export const metadata = {title: '방문 분석'};

const VISIT_COLUMNS = [
  {key: 'visitors', label: '방문자'},
  {key: 'visits', label: '방문'},
  {key: 'conversions', label: '전환'},
];

function toItems(rows: BreakdownRow[], translate = false) {
  return rows.map((r) => ({
    label: translate ? displayLabel(r.label) : r.label,
    values: {visitors: r.visitors, visits: r.visits, conversions: r.conversions},
  }));
}

/** 방문 분석: SDK 가 보낸 방문을 기간별로 (계획 문서 §3 정의) */
export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{days?: string}>;
}) {
  const {site} = await requireSite();
  const period = parsePeriod((await searchParams).days);
  const now = new Date();
  const db = getDb();
  const [report, insights, install] = await Promise.all([
    getAnalytics(db, site.id, period, now),
    getInsights(db, site.id, period, now),
    getInstallStatus(db, site.id, now),
  ]);
  const {summary} = report;
  const bounced = summary.visits - summary.engagedVisits;

  return (
    <div className="gap-nemo-6 flex flex-col">
      <PageHeader
        title="방문 분석"
        description={`사이트에 붙인 SDK 가 보낸 방문. 날짜는 한국 시간 기준이고, 기록은 ${retentionMonths()}개월 보관합니다.`}
        actions={<PeriodPicker value={period} />}
      />

      {install.lastReceivedAt ? null : (
        <Alert color="information">
          {/* 한 문단으로 묶는다 — 안 묶으면 알림 상자가 글·링크·글을 세 줄로 쌓는다 */}
          <p>
            아직 받은 방문이 없습니다.{' '}
            <Link href="/settings" className="underline">
              설정
            </Link>
            에서 도메인을 저장하고 설치 코드를 사이트에 붙이세요.
          </p>
        </Alert>
      )}

      <section aria-label="요약" className="gap-nemo-4 grid grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="방문자"
          value={summary.visitors}
          hint={`신규 ${summary.newVisitors} · 재방문 ${summary.returningVisitors}${
            insights.loggedInAccounts ? ` · 로그인 ${insights.loggedInAccounts}` : ''
          }`}
        />
        <StatCard label="방문" value={summary.visits} hint="마지막 활동 후 10분이 지나면 새 방문" />
        <StatCard
          label="전환"
          value={summary.conversions}
          hint={`방문 대비 ${formatRate(summary.conversions, summary.visits)}`}
        />
        <StatCard label="지금 보는 사람" value={summary.realtime} hint="최근 5분 안에 활동" />
      </section>

      <section className="gap-nemo-4 grid grid-cols-1 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="text-label-lg">날짜별 방문</CardTitle>
          </CardHeader>
          <CardContent>
            <VisitsChart daily={report.daily} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-label-lg">참여</CardTitle>
          </CardHeader>
          <CardContent className="gap-nemo-4 flex flex-col">
            <dl className="gap-nemo-4 grid grid-cols-2">
              <div>
                <dt className="text-label-xs text-text-dimmed">참여율</dt>
                <dd className="text-heading-h4 tabular-nums">
                  {formatRate(summary.engagedVisits, summary.visits)}
                </dd>
              </div>
              <div>
                <dt className="text-label-xs text-text-dimmed">이탈률</dt>
                <dd className="text-heading-h4 tabular-nums">
                  {formatRate(bounced, summary.visits)}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-label-xs text-text-dimmed">방문자당 평균 참여 시간</dt>
                <dd className="text-heading-h4 tabular-nums">
                  {formatDuration(summary.avgEngagementMsPerVisitor)}
                </dd>
              </div>
            </dl>
            <p className="text-label-xs text-text-dimmed">
              참여 = 10초 이상 머물렀거나, 2페이지 이상 봤거나, 전환이 있던 방문. 나머지는 이탈.
              시간은 탭이 화면에 보인 동안만 셉니다.
            </p>
          </CardContent>
        </Card>
      </section>

      <section className="gap-nemo-4 grid grid-cols-1 lg:grid-cols-2">
        <BreakdownCard
          title="유입"
          labelHeader="출처 / 매체"
          columns={VISIT_COLUMNS}
          items={toItems(report.sources)}
        />
        <BreakdownCard
          title="캠페인"
          labelHeader="utm_campaign"
          columns={VISIT_COLUMNS}
          items={toItems(report.campaigns)}
        />
        <ConversionPathsCard insights={insights} />
        <BreakdownCard
          title="이벤트"
          description="track() 으로 보낸 이름별. 아래 작은 글씨는 자주 나온 속성값"
          labelHeader="이름"
          columns={[
            {key: 'count', label: '횟수'},
            {key: 'visitors', label: '사람'},
          ]}
          items={insights.events.map((e) => ({
            label: e.name,
            badge: e.isConversion ? '전환' : undefined,
            note: e.topProps.length ? e.topProps.join(' · ') : undefined,
            values: {count: e.count, visitors: e.visitors},
          }))}
        />
        <BreakdownCard
          title="페이지별 읽은 정도"
          description="방문 1번 기준 평균. 시간은 탭이 보인 동안만, 스크롤은 그 방문에서 가장 많이 내린 위치"
          labelHeader="경로"
          columns={[
            {key: 'visits', label: '방문'},
            {key: 'time', label: '평균 시간', format: 'duration'},
            {key: 'scroll', label: '스크롤', format: 'percent'},
          ]}
          items={insights.pages.map((p) => ({
            label: p.label,
            values: {visits: p.visits, time: p.avgEngagementMs, scroll: p.avgScrollDepth},
          }))}
        />
        <BreakdownCard
          title="첫 페이지"
          labelHeader="경로"
          columns={VISIT_COLUMNS}
          items={toItems(report.landingPages)}
        />
        <BreakdownCard
          title="페이지"
          labelHeader="경로"
          columns={[
            {key: 'views', label: '조회'},
            {key: 'visitors', label: '방문자'},
          ]}
          items={report.pages.map((p) => ({
            label: p.label,
            values: {views: p.views, visitors: p.visitors},
          }))}
        />
        <BreakdownCard
          title="앱 안 브라우저"
          labelHeader="열린 곳"
          columns={VISIT_COLUMNS}
          items={toItems(report.inApp, true)}
        />
        <BreakdownCard
          title="기기"
          labelHeader="기기"
          columns={VISIT_COLUMNS}
          items={toItems(report.devices, true)}
        />
        <BreakdownCard
          title="브라우저"
          labelHeader="브라우저"
          columns={VISIT_COLUMNS}
          items={toItems(report.browsers, true)}
        />
        <BreakdownCard
          title="OS"
          labelHeader="OS"
          columns={VISIT_COLUMNS}
          items={toItems(report.os, true)}
        />
        {report.countries.length ? (
          <BreakdownCard
            title="국가"
            labelHeader="국가"
            columns={VISIT_COLUMNS}
            items={toItems(report.countries)}
          />
        ) : null}
        {report.languages.length ? (
          <BreakdownCard
            title="언어"
            labelHeader="브라우저 언어"
            columns={VISIT_COLUMNS}
            items={toItems(report.languages, true)}
          />
        ) : null}
        {report.contents.length ? (
          <BreakdownCard
            title="광고 소재"
            labelHeader="utm_content"
            columns={VISIT_COLUMNS}
            items={toItems(report.contents)}
          />
        ) : null}
        {report.terms.length ? (
          <BreakdownCard
            title="검색어"
            labelHeader="utm_term"
            columns={VISIT_COLUMNS}
            items={toItems(report.terms)}
          />
        ) : null}
      </section>
    </div>
  );
}
