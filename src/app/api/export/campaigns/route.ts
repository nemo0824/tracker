import {getDb} from '@/db';
import {listCampaignSummaries} from '@/server/campaigns';
import {csvResponse, toCsv} from '@/server/csv';
import {requireSite} from '@/server/session';

export const dynamic = 'force-dynamic';

/** 캠페인 목록 CSV (로그인한 회원의 사이트만). 보관한 캠페인도 「상태」 칸과 함께 넣는다 */
export async function GET() {
  const {site} = await requireSite();
  const rows = await listCampaignSummaries(getDb(), site.id, new Date(), {
    includeArchived: true,
  });
  const body = toCsv(
    [
      '캠페인',
      'utm_campaign',
      '만든 날',
      '링크 수',
      '클릭',
      '고유 클릭',
      '걸러낸 봇',
      '방문',
      '전환',
      '상태',
    ],
    rows.map((r) => [
      r.name,
      r.slug,
      r.createdAt.toISOString().slice(0, 10),
      r.linkCount,
      r.clicks,
      r.uniqueClicks,
      r.bots,
      r.visits,
      r.conversions,
      r.archivedAt ? '보관' : '진행',
    ])
  );
  return csvResponse(`캠페인_${new Date().toISOString().slice(0, 10)}.csv`, body);
}
