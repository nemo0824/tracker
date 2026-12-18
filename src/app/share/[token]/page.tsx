import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@nemo0824/ui';
import {notFound} from 'next/navigation';

import {TrackerMark} from '@/components/auth/AuthLogo';
import {ChannelChart, DailyChart} from '@/components/campaigns/CampaignCharts';
import {FunnelCell} from '@/components/campaigns/FunnelCell';
import {StatCard} from '@/components/campaigns/StatCard';
import {getDb} from '@/db';
import {formatKstDate, formatNumber} from '@/lib/format';
import {getCampaignDetail} from '@/server/campaigns';
import {listChartNotes} from '@/server/chartNotes';
import {getInstallStatus} from '@/server/funnel';
import {resolveShareToken} from '@/server/share';

import type {Metadata} from 'next';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: '캠페인 리포트',
  robots: {index: false, follow: false},
  referrer: 'no-referrer',
};

/**
 * 공유 화면: 로그인 없이 캠페인 하나의 숫자만 읽는다.
 * 토큰의 캠페인 하나로만 조회하고, 짧은 주소·목적지·API 키·회원 정보·수정 기능은 보여 주지 않는다
 */
export default async function SharePage({params}: {params: Promise<{token: string}>}) {
  const {token} = await params;
  const db = getDb();
  const shared = await resolveShareToken(db, token);
  if (!shared) notFound();

  const now = new Date();
  const [detail, install, notes] = await Promise.all([
    getCampaignDetail(db, shared.siteId, shared.campaignId, now),
    getInstallStatus(db, shared.siteId, now),
    listChartNotes(db, shared.siteId, shared.campaignId),
  ]);
  if (!detail) notFound();
  const installed = install.lastReceivedAt !== null;

  const totals = detail.links.reduce(
    (acc, l) => ({
      clicks: acc.clicks + l.clicks,
      unique: acc.unique + l.uniqueClicks,
      visits: acc.visits + l.visits,
      conversions: acc.conversions + l.conversions,
    }),
    {clicks: 0, unique: 0, visits: 0, conversions: 0}
  );
  const chartLinks = detail.links.map((l) => ({id: l.id, channel: l.channel, clicks: l.clicks}));

  return (
    <div className="bg-background-body min-h-screen">
      <header className="border-border-default px-nemo-6 py-nemo-4 gap-nemo-2 flex items-center border-b">
        <TrackerMark size={22} className="shrink-0" />
        <span className="text-label-lg">Tracker</span>
        <span className="text-label-xs text-text-dimmed">읽기 전용 리포트</span>
      </header>
      <main className="gap-nemo-6 p-nemo-6 mx-auto flex max-w-6xl flex-col">
        <div className="gap-nemo-2 flex flex-col">
          <h1 className="text-heading-h2">{detail.name}</h1>
          <p className="text-body-sm text-text-dimmed">
            {formatKstDate(detail.createdAt)} 시작 · 채널 {detail.links.length}개 · 숫자는 지금
            기준(봇·미리보기 제외)
          </p>
        </div>

        <section aria-label="요약" className="gap-nemo-4 grid sm:grid-cols-2 lg:grid-cols-4">
          <StatCard label="클릭" value={totals.clicks} hint="봇·미리보기 제외" />
          <StatCard label="고유 클릭" value={totals.unique} hint="같은 기기 10분 안 재클릭 제외" />
          <Card className="gap-nemo-2 py-nemo-5 sm:col-span-2">
            <CardHeader className="px-nemo-5">
              <CardDescription>클릭 → 방문 → 전환</CardDescription>
            </CardHeader>
            <CardContent className="px-nemo-5">
              <FunnelCell
                clicks={totals.clicks}
                visits={installed ? totals.visits : null}
                conversions={installed ? totals.conversions : null}
              />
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
            <CardTitle className="text-label-lg">채널별 숫자</CardTitle>
          </CardHeader>
          <CardContent>
            <Table aria-label="채널별 숫자">
              <TableHeader>
                <TableRow>
                  <TableHead>채널</TableHead>
                  <TableHead className="text-right">클릭</TableHead>
                  <TableHead className="text-right">고유</TableHead>
                  <TableHead className="text-right">방문</TableHead>
                  <TableHead className="text-right">전환</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {detail.links.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell>{l.channel}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatNumber(l.clicks)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatNumber(l.uniqueClicks)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {installed ? formatNumber(l.visits) : '—'}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {installed ? formatNumber(l.conversions) : '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        {notes.length ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-label-lg">메모</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="gap-nemo-2 flex flex-col">
                {notes.map((n) => (
                  <li key={n.id} className="gap-nemo-3 flex items-baseline">
                    <span className="text-label-xs text-text-dimmed tabular-nums">{n.day}</span>
                    <span className="text-label-md">{n.text}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ) : null}
      </main>
    </div>
  );
}
