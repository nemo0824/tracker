'use client';

import {useState} from 'react';

import {
  ActionIcon,
  Badge,
  Button,
  CopyButton,
  DataTable,
  modals,
  TextInput,
  toast,
  Tooltip,
} from '@nemo0824/ui';
import {
  ArchiveIcon,
  ArchiveRestoreIcon,
  CheckIcon,
  CopyIcon,
  PencilIcon,
  QrCodeIcon,
} from 'lucide-react';
import {useRouter} from 'next/navigation';

import {formatNumber, shortLinkUrl} from '@/lib/format';
import {setLinkArchivedAction, updateLinkDestinationAction} from '@/server/actions';

import {QrCode} from './QrCode';

import type {ColumnDef} from '@tanstack/react-table';

export interface LinkRow {
  id: string;
  code: string;
  channel: string;
  destinationUrl: string;
  utmSource: string;
  utmMedium: string;
  archived: boolean;
  clicks: number;
  uniqueClicks: number;
  bots: number;
  /** SDK 설치 전이면 null */
  visits: number | null;
  conversions: number | null;
}

function DestinationForm({link, onDone}: {link: LinkRow; onDone: () => void}) {
  const router = useRouter();
  const [value, setValue] = useState(link.destinationUrl);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    try {
      const result = await updateLinkDestinationAction({linkId: link.id, destination: value});
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success('목적지를 바꿨습니다. 짧은 주소·QR 은 그대로입니다.');
      onDone();
      router.refresh();
    } catch {
      setError('저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} className="gap-nemo-4 flex flex-col">
      <TextInput
        label="목적지 주소"
        type="url"
        required
        value={value}
        onChange={(e) => setValue(e.target.value)}
        error={error}
        data-autofocus
      />
      <div className="gap-nemo-3 flex justify-end">
        <Button type="button" variant="default" onClick={onDone}>
          취소
        </Button>
        <Button type="submit" loading={pending}>
          저장
        </Button>
      </div>
    </form>
  );
}

/** 캠페인의 채널별 링크: 짧은 주소 복사, QR, 목적지 수정, 보관 */
export function LinkTable({
  links,
  baseUrl,
  campaignSlug,
  canEdit,
}: {
  links: LinkRow[];
  baseUrl: string;
  campaignSlug: string;
  /** false(보기 팀원)면 복사·QR 만 — 목적지 바꾸기·보관 버튼을 숨긴다 */
  canEdit: boolean;
}) {
  const router = useRouter();

  const openQr = (link: LinkRow) =>
    modals.open({
      title: `${link.channel} QR 코드`,
      children: (
        <QrCode
          url={shortLinkUrl(baseUrl, link.code)}
          fileName={`${campaignSlug}_${link.utmSource}`}
        />
      ),
    });

  const openEdit = (link: LinkRow) => {
    const id = modals.open({
      title: `${link.channel} 목적지 바꾸기`,
      children: <DestinationForm link={link} onDone={() => modals.close(id)} />,
    });
  };

  const toggleArchive = (link: LinkRow) =>
    modals.confirm({
      title: link.archived ? '링크를 다시 꺼낼까요?' : '링크를 보관할까요?',
      description: link.archived
        ? '목록의 활성 링크 수에 다시 포함됩니다.'
        : '보관해도 이미 뿌린 링크는 계속 열립니다. 활성 링크 수에서만 빠집니다.',
      confirmLabel: link.archived ? '꺼내기' : '보관',
      onConfirm: async () => {
        const result = await setLinkArchivedAction({linkId: link.id, archived: !link.archived});
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        router.refresh();
      },
      onError: () => toast.error('처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'),
    });

  const columns: ColumnDef<LinkRow>[] = [
    {
      accessorKey: 'channel',
      header: '채널',
      cell: ({row}) => (
        <div className="flex flex-col">
          <span className="text-label-md gap-nemo-2 flex items-center">
            {row.original.channel}
            {row.original.archived ? (
              <Badge color="gray" variant="light" size="xs">
                보관됨
              </Badge>
            ) : null}
          </span>
          <span className="text-label-xs text-text-dimmed font-mono">
            {row.original.utmSource} / {row.original.utmMedium}
          </span>
          {/* 폰에서만: 숫자 칸은 옆으로 밀어야 보이므로 핵심 숫자를 채널 아래에 한 번 더 */}
          <span className="text-label-xs text-text-dimmed tabular-nums sm:hidden">
            클릭 {formatNumber(row.original.clicks)} · 고유{' '}
            {formatNumber(row.original.uniqueClicks)}
          </span>
        </div>
      ),
    },
    {
      id: 'short',
      header: '짧은 주소',
      enableSorting: false,
      cell: ({row}) => {
        const url = shortLinkUrl(baseUrl, row.original.code);
        return (
          <div className="gap-nemo-2 flex items-center">
            <span className="text-label-sm font-mono">{url.replace(/^https?:\/\//, '')}</span>
            <CopyButton value={url}>
              {({copied, copy}) => (
                <Tooltip label={copied ? '복사했습니다' : '복사'}>
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    size="sm"
                    aria-label={`${row.original.channel} 짧은 주소 복사`}
                    onClick={(e) => {
                      e.stopPropagation();
                      copy();
                    }}
                  >
                    {copied ? <CheckIcon /> : <CopyIcon />}
                  </ActionIcon>
                </Tooltip>
              )}
            </CopyButton>
          </div>
        );
      },
    },
    {
      accessorKey: 'clicks',
      header: '클릭',
      cell: ({row}) => <span className="tabular-nums">{formatNumber(row.original.clicks)}</span>,
    },
    {
      accessorKey: 'uniqueClicks',
      header: '고유',
      cell: ({row}) => (
        <span className="tabular-nums">{formatNumber(row.original.uniqueClicks)}</span>
      ),
    },
    {
      accessorKey: 'bots',
      header: '봇',
      cell: ({row}) => (
        <span className="text-text-dimmed tabular-nums">{formatNumber(row.original.bots)}</span>
      ),
    },
    {
      accessorKey: 'visits',
      header: '방문',
      cell: ({row}) => (
        <span className="tabular-nums">
          {row.original.visits === null ? '—' : formatNumber(row.original.visits)}
        </span>
      ),
    },
    {
      accessorKey: 'conversions',
      header: '전환',
      cell: ({row}) => (
        <span className="tabular-nums">
          {row.original.conversions === null ? '—' : formatNumber(row.original.conversions)}
        </span>
      ),
    },
    {
      accessorKey: 'destinationUrl',
      header: '목적지',
      enableSorting: false,
      cell: ({row}) => (
        <span
          className="text-label-sm text-text-dimmed block max-w-64 truncate"
          title={row.original.destinationUrl}
        >
          {row.original.destinationUrl}
        </span>
      ),
    },
    {
      id: 'actions',
      header: () => <span className="sr-only">동작</span>,
      enableSorting: false,
      cell: ({row}) => (
        <div className="gap-nemo-1 flex justify-end">
          <Tooltip label="QR 코드">
            <ActionIcon
              variant="subtle"
              color="gray"
              size="sm"
              aria-label={`${row.original.channel} QR 코드`}
              onClick={() => openQr(row.original)}
            >
              <QrCodeIcon />
            </ActionIcon>
          </Tooltip>
          {canEdit ? (
            <>
              <Tooltip label="목적지 바꾸기">
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  size="sm"
                  aria-label={`${row.original.channel} 목적지 바꾸기`}
                  onClick={() => openEdit(row.original)}
                >
                  <PencilIcon />
                </ActionIcon>
              </Tooltip>
              <Tooltip label={row.original.archived ? '꺼내기' : '보관'}>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  size="sm"
                  aria-label={`${row.original.channel} ${row.original.archived ? '꺼내기' : '보관'}`}
                  onClick={() => toggleArchive(row.original)}
                >
                  {row.original.archived ? <ArchiveRestoreIcon /> : <ArchiveIcon />}
                </ActionIcon>
              </Tooltip>
            </>
          ) : null}
        </div>
      ),
    },
  ];

  return <DataTable columns={columns} data={links} pageSize={0} emptyMessage="링크가 없습니다." />;
}
