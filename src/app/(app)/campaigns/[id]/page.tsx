import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
} from '@nemo0824/ui';
import {DownloadIcon} from 'lucide-react';
import {notFound} from 'next/navigation';

import {CampaignActions} from '@/components/campaigns/CampaignActions';
import {ChannelChart, DailyChart} from '@/components/campaigns/CampaignCharts';
import {ChartNotes} from '@/components/campaigns/ChartNotes';
import {FunnelCell} from '@/components/campaigns/FunnelCell';
import {LinkTable} from '@/components/campaigns/LinkTable';
import {NoteEditor} from '@/components/campaigns/NoteEditor';
import {ShareLinkCard} from '@/components/campaigns/ShareLinkCard';
import {StatCard} from '@/components/campaigns/StatCard';
import {getDb} from '@/db';
import {formatKstDate} from '@/lib/format';
import {getCampaignDetail} from '@/server/campaigns';
import {listChartNotes} from '@/server/chartNotes';
import {getInstallStatus} from '@/server/funnel';
import {kstDate} from '@/server/redirect/clickRules';
import {requireSite} from '@/server/session';
import {getShareToken} from '@/server/share';
import {listPresets} from '@/server/sites';
import {hasRole} from '@/server/team';
import {getPublicBaseUrl} from '@/server/urls';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function CampaignDetailPage({params}: {params: Promise<{id: string}>}) {
  const {id} = await params;
  if (!UUID_PATTERN.test(id)) notFound();
  const {site, role} = await requireSite();
  const canEdit = hasRole(role, 'editor');
  const now = new Date();
  const [detail, baseUrl, install, notes, shareToken, presets] = await Promise.all([
    getCampaignDetail(getDb(), site.id, id, now),
    getPublicBaseUrl(),
    getInstallStatus(getDb(), site.id, now),
    listChartNotes(getDb(), site.id, id),
    getShareToken(getDb(), site.id, id),
    canEdit ? listPresets(getDb(), site.id) : Promise.resolve([]),
  ]);
  if (!detail) notFound();
  const archived = detail.archivedAt !== null;
  // 이미 링크가 있는 채널 (같은 source·medium) — 「채널 추가」에서 고를 수 없게
  const usedPairs = new Set(detail.links.map((l) => `${l.utmSource}/${l.utmMedium}`));
  const existingPresetIds = presets
    .filter((p) => usedPairs.has(`${p.source}/${p.medium}`))
    .map((p) => p.id);
  const installed = install.lastReceivedAt !== null;

  const totals = detail.links.reduce(
    (acc, l) => ({
      clicks: acc.clicks + l.clicks,
      unique: acc.unique + l.uniqueClicks,
      bots: acc.bots + l.bots,
      visits: acc.visits + l.visits,
      conversions: acc.conversions + l.conversions,
    }),
    {clicks: 0, unique: 0, bots: 0, visits: 0, conversions: 0}
  );
  const chartLinks = detail.links.map((l) => ({id: l.id, channel: l.channel, clicks: l.clicks}));

  return (
    <div className="gap-nemo-6 flex flex-col">
      {/* 좁은 화면: 버튼 묶음이 화면 폭을 넘지 않게 막아 여러 줄로 접히게 한다 (없으면 화면이 옆으로 밀린다) */}
      <PageHeader
        className="*:max-w-full"
        title={detail.name}
        description={`${archived ? '보관됨 · ' : ''}utm_campaign=${detail.slug} · ${formatKstDate(detail.createdAt)} 만듦 · 링크 ${detail.links.length}개`}
        actions={
          <div className="gap-nemo-2 flex flex-wrap">
            {canEdit ? (
              <CampaignActions
                campaignId={detail.id}
                name={detail.name}
                archived={archived}
                presets={presets.map((p) => ({
                  id: p.id,
                  label: p.label,
                  source: p.source,
                  medium: p.medium,
                }))}
                existingPresetIds={existingPresetIds}
                defaultDestination={
                  detail.links.find((l) => !l.archivedAt)?.destinationUrl ??
                  detail.links[0]?.destinationUrl ??
                  site.defaultDestination ??
                  ''
                }
              />
            ) : null}
            <Button asChild variant="default" leftSection={<DownloadIcon />}>
              <a href={`/api/export/campaigns/${detail.id}`} download>
                CSV 받기
              </a>
            </Button>
          </div>
        }
      />

      <section aria-label="요약" className="gap-nemo-4 grid sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="클릭" value={totals.clicks} hint="봇·미리보기 제외" />
        <StatCard label="고유 클릭" value={totals.unique} hint="같은 기기 10분 안 재클릭 제외" />
        <StatCard label="걸러낸 봇" value={totals.bots} hint="카톡 미리보기·검색 수집기 등" />
        <Card className="gap-nemo-2 py-nemo-5">
          <CardHeader className="px-nemo-5">
            <CardDescription>클릭 → 방문 → 전환</CardDescription>
          </CardHeader>
          <CardContent className="px-nemo-5">
            <FunnelCell
              clicks={totals.clicks}
              visits={installed ? totals.visits : null}
              conversions={installed ? totals.conversions : null}
            />
            <p className="text-label-xs text-text-dimmed mt-nemo-3">
              {installed
                ? '방문 = 이 링크로 들어와 SDK 가 기록한 방문, 전환 = 그중 전환 이벤트가 있던 방문'
                : '방문·전환은 사이트에 SDK 를 붙이면 집계됩니다.'}
            </p>
          </CardContent>
        </Card>
      </section>

      <section className="gap-nemo-4 grid grid-cols-1 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle className="text-label-lg">최근 30일 채널별 클릭</CardTitle>
          </CardHeader>
          <CardContent>
            <DailyChart links={chartLinks} daily={detail.daily} notes={notes} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-label-lg">채널 비교</CardTitle>
          </CardHeader>
          <CardContent>
            <ChannelChart links={chartLinks} />
          </CardContent>
        </Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="text-label-lg">링크</CardTitle>
          <CardDescription>
            짧은 주소를 홍보물에 붙이세요. 목적지를 바꿔도 짧은 주소와 QR 은 그대로입니다.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <LinkTable
            baseUrl={baseUrl}
            campaignSlug={detail.slug}
            canEdit={canEdit}
            links={detail.links.map((l) => ({
              id: l.id,
              code: l.code,
              channel: l.channel,
              destinationUrl: l.destinationUrl,
              utmSource: l.utmSource,
              utmMedium: l.utmMedium,
              archived: l.archivedAt !== null,
              clicks: l.clicks,
              uniqueClicks: l.uniqueClicks,
              bots: l.bots,
              visits: installed ? l.visits : null,
              conversions: installed ? l.conversions : null,
            }))}
          />
        </CardContent>
      </Card>

      <section className="gap-nemo-4 grid grid-cols-1 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-label-lg">그래프 메모</CardTitle>
            <CardDescription>날짜에 한 줄. 위 날짜별 차트에 점선으로 보입니다.</CardDescription>
          </CardHeader>
          <CardContent>
            <ChartNotes
              campaignId={detail.id}
              notes={notes}
              today={kstDate(now)}
              canEdit={canEdit}
            />
          </CardContent>
        </Card>
        {/* 공유 주소 만들기·끊기는 편집 이상 (보기 팀원에겐 카드를 숨긴다) */}
        {canEdit ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-label-lg">공유</CardTitle>
              <CardDescription>로그인 없이 보는 읽기 전용 리포트 주소</CardDescription>
            </CardHeader>
            <CardContent>
              <ShareLinkCard
                campaignId={detail.id}
                shareUrl={shareToken ? `${baseUrl}/share/${shareToken}` : null}
              />
            </CardContent>
          </Card>
        ) : null}
      </section>

      <Card className="max-w-2xl">
        <CardContent>
          {canEdit ? (
            <NoteEditor campaignId={detail.id} initialNote={detail.note ?? ''} />
          ) : (
            <p className="text-body-md whitespace-pre-wrap">
              {detail.note || <span className="text-text-dimmed">캠페인 메모가 없습니다.</span>}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
