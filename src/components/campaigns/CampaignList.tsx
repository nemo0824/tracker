'use client';

import {useMemo, useState} from 'react';

import {Button, ListPageBlock, type ListPageColumnDef} from '@nemo0824/ui';
import {ArchiveIcon, DownloadIcon, PlusIcon} from 'lucide-react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';

import {formatKstDate, formatNumber} from '@/lib/format';

import {FunnelCell} from './FunnelCell';
import {Sparkline} from './Sparkline';

export interface CampaignRow {
  id: string;
  name: string;
  archived: boolean;
  createdAt: string;
  linkCount: number;
  clicks: number;
  uniqueClicks: number;
  bots: number;
  /** SDK 설치 전이면 null */
  visits: number | null;
  conversions: number | null;
  daily: number[];
}

const columns: ListPageColumnDef<CampaignRow>[] = [
  {
    accessorKey: 'name',
    header: '캠페인',
    cell: ({row}) => (
      // 좁은 화면: 긴 이름이 표를 밀어내지 않게 칸 폭을 막고 줄바꿈을 허용한다
      <div className="flex max-w-56 min-w-40 flex-col whitespace-normal sm:max-w-none">
        <Link
          href={`/campaigns/${row.original.id}`}
          className="text-label-md text-text-default hover:underline"
          onClick={(e) => e.stopPropagation()}
        >
          {row.original.name}
        </Link>
        <span className="text-label-xs text-text-dimmed">
          {row.original.archived ? '보관됨 · ' : ''}링크 {row.original.linkCount}개 ·{' '}
          {formatKstDate(row.original.createdAt)}
        </span>
        {/* 폰에서만: 숫자 칸은 옆으로 밀어야 보이므로 핵심 숫자를 이름 아래에 한 번 더 */}
        <span className="text-label-xs text-text-dimmed tabular-nums sm:hidden">
          클릭 {formatNumber(row.original.clicks)} · 고유 {formatNumber(row.original.uniqueClicks)}
        </span>
      </div>
    ),
  },
  {
    id: 'funnel',
    header: '클릭 → 방문 → 전환',
    enableSorting: false,
    cell: ({row}) => (
      <FunnelCell
        clicks={row.original.clicks}
        visits={row.original.visits}
        conversions={row.original.conversions}
      />
    ),
  },
  {
    accessorKey: 'uniqueClicks',
    header: '고유 클릭',
    cell: ({row}) => (
      <span className="tabular-nums">{formatNumber(row.original.uniqueClicks)}</span>
    ),
  },
  {
    accessorKey: 'bots',
    header: '걸러낸 봇',
    cell: ({row}) => (
      <span className="text-text-dimmed tabular-nums">{formatNumber(row.original.bots)}</span>
    ),
  },
  {
    id: 'trend',
    header: '최근 7일',
    enableSorting: false,
    cell: ({row}) => (
      <Sparkline
        values={row.original.daily}
        label={`최근 7일 클릭 ${row.original.daily.join(', ')}`}
      />
    ),
  },
];

/** 캠페인 목록: 이름 검색 + 한 줄마다 깔때기·고유 클릭·봇·7일 추이 */
/** canEdit=false(보기 팀원)면 「새 캠페인」 버튼을 숨긴다 (서버 액션도 따로 막는다) */
/** showArchived 면 보관한 캠페인도 「보관됨」 표시와 함께 보인다 (주소 ?archived=1) */
export function CampaignList({
  rows,
  canEdit,
  showArchived,
}: {
  rows: CampaignRow[];
  canEdit: boolean;
  showArchived: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : rows;
  }, [rows, query]);

  return (
    <ListPageBlock
      title="캠페인"
      description="홍보물 하나에 채널별 짧은 링크가 딸립니다. 봇·미리보기 클릭은 숫자에서 뺍니다."
      actions={
        <div className="gap-nemo-2 flex flex-wrap">
          <Button asChild variant="default" leftSection={<ArchiveIcon />}>
            <Link href={showArchived ? '/campaigns' : '/campaigns?archived=1'}>
              {showArchived ? '진행 중만 보기' : '보관함 보기'}
            </Link>
          </Button>
          <Button asChild variant="default" leftSection={<DownloadIcon />}>
            <a href="/api/export/campaigns" download>
              CSV 받기
            </a>
          </Button>
          {canEdit ? (
            <Button asChild leftSection={<PlusIcon />}>
              <Link href="/campaigns/new">새 캠페인</Link>
            </Button>
          ) : null}
        </div>
      }
      columns={columns}
      data={filtered}
      search={{value: query, onChange: setQuery, placeholder: '캠페인 이름으로 찾기'}}
      onRowClick={(row) => router.push(`/campaigns/${row.id}`)}
      emptyMessage={
        query
          ? '찾는 캠페인이 없습니다.'
          : showArchived
            ? '캠페인이 없습니다.'
            : '진행 중인 캠페인이 없습니다. 새 캠페인을 만들거나 보관함을 확인해 보세요.'
      }
      pageSize={20}
      summary={`캠페인 ${filtered.length}개`}
    />
  );
}
