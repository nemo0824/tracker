import {getDb} from '@/db';
import {getCampaignDetail} from '@/server/campaigns';
import {csvResponse, toCsv} from '@/server/csv';
import {requireSite} from '@/server/session';
import {getPublicBaseUrl} from '@/server/urls';

export const dynamic = 'force-dynamic';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 캠페인 하나의 링크별 숫자 CSV. 남의 캠페인이면 404 */
export async function GET(_request: Request, {params}: {params: Promise<{id: string}>}) {
  const {id} = await params;
  if (!UUID_PATTERN.test(id)) return new Response('Not Found', {status: 404});
  const {site} = await requireSite();
  const detail = await getCampaignDetail(getDb(), site.id, id, new Date());
  if (!detail) return new Response('Not Found', {status: 404});
  const baseUrl = await getPublicBaseUrl();
  const body = toCsv(
    [
      '채널',
      '짧은 주소',
      'utm_source',
      'utm_medium',
      '목적지',
      '보관',
      '클릭',
      '고유 클릭',
      '걸러낸 봇',
      '방문',
      '전환',
    ],
    detail.links.map((l) => [
      l.channel,
      `${baseUrl}/r/${l.code}`,
      l.utmSource,
      l.utmMedium,
      l.destinationUrl,
      l.archivedAt ? '보관' : '',
      l.clicks,
      l.uniqueClicks,
      l.bots,
      l.visits,
      l.conversions,
    ])
  );
  return csvResponse(`${detail.name}_링크.csv`, body);
}
