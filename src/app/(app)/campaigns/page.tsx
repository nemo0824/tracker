import {Card, CardContent, CardHeader, CardTitle} from '@nemo0824/ui';

import {CampaignList} from '@/components/campaigns/CampaignList';
import {OverviewChart} from '@/components/campaigns/OverviewChart';
import {StatCard} from '@/components/campaigns/StatCard';
import {getDb} from '@/db';
import {getOverview, listCampaignSummaries} from '@/server/campaigns';
import {getInstallStatus} from '@/server/funnel';
import {requireSite} from '@/server/session';
import {hasRole} from '@/server/team';

export const metadata = {title: '캠페인'};

export default async function CampaignsPage({
  searchParams,
}: {
  searchParams: Promise<{archived?: string}>;
}) {
  // ?archived=1 → 보관한 캠페인도 같이 보기 (「보관함 보기」)
  const showArchived = (await searchParams).archived === '1';
  const {site, role} = await requireSite();
  const now = new Date();
  const db = getDb();
  const [overview, summaries, install] = await Promise.all([
    getOverview(db, site.id, now),
    listCampaignSummaries(db, site.id, now, {includeArchived: showArchived}),
    getInstallStatus(db, site.id, now),
  ]);
  const installed = install.lastReceivedAt !== null;

  return (
    <div className="gap-nemo-6 flex flex-col">
      {/* 숫자 4개는 2×2 로 묶고 차트를 옆에 둔다 (카드가 차트 높이만큼 늘어나지 않게) */}
      <section
        aria-label="요약"
        className="gap-nemo-4 grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
      >
        <div className="gap-nemo-4 grid grid-cols-2">
          <StatCard label="오늘 클릭" value={overview.today} hint="한국 시간 기준" />
          <StatCard label="최근 7일 클릭" value={overview.week} />
          <StatCard
            label="최근 7일 고유 클릭"
            value={overview.weekUnique}
            hint="같은 기기 10분 안 재클릭 제외"
          />
          <StatCard label="활성 링크" value={overview.activeLinks} hint="보관한 링크 제외" />
        </div>
        <Card className="gap-nemo-2 py-nemo-5">
          <CardHeader className="px-nemo-5">
            <CardTitle className="text-label-md">최근 7일</CardTitle>
          </CardHeader>
          <CardContent className="px-nemo-5">
            <OverviewChart series={overview.series} />
          </CardContent>
        </Card>
      </section>

      <CampaignList
        canEdit={hasRole(role, 'editor')}
        showArchived={showArchived}
        rows={summaries.map((s) => ({
          id: s.id,
          name: s.name,
          archived: s.archivedAt !== null,
          createdAt: s.createdAt.toISOString(),
          linkCount: s.linkCount,
          clicks: s.clicks,
          uniqueClicks: s.uniqueClicks,
          bots: s.bots,
          visits: installed ? s.visits : null,
          conversions: installed ? s.conversions : null,
          daily: s.daily,
        }))}
      />
    </div>
  );
}
