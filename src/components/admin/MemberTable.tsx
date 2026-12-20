'use client';

import {Badge, Button, Code, CopyButton, DataTable, modals, toast} from '@nemo0824/ui';
import {CheckIcon, CopyIcon} from 'lucide-react';
import {useRouter} from 'next/navigation';

import {formatKstDate, formatNumber} from '@/lib/format';
import {rotateMemberKeyAction, setMemberStatusAction} from '@/server/actions';

import type {MemberStatus} from '@/server/members';
import type {ColumnDef} from '@tanstack/react-table';

export interface MemberRow {
  id: string;
  name: string;
  email: string;
  status: MemberStatus;
  createdAt: string;
  apiKey: string | null;
  linkCount: number;
  isSelf: boolean;
  isSuperAdmin: boolean;
}

const STATUS_LABEL: Record<MemberStatus, string> = {
  pending: '승인 대기',
  active: '사용 중',
  suspended: '정지',
};
const STATUS_COLOR = {pending: 'warning', active: 'success', suspended: 'accent'} as const;
const failMessage = '처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';

function KeyCell({member}: {member: MemberRow}) {
  const router = useRouter();
  // 승인 전엔 키를 보여 주지 않는다 (전달은 승인 뒤에). 가입 때 사이트를 만들지 않으므로 키가 아직 없을 수도 있다
  if (member.status !== 'active' && !member.isSuperAdmin)
    return <span className="text-text-dimmed text-body-sm">승인 후 발급</span>;
  if (!member.apiKey) return <span className="text-text-dimmed">—</span>;

  const rotate = () =>
    modals.confirm({
      title: `${member.email} 의 키를 새로 발급할까요?`,
      description:
        '이전 키로 보내는 수집은 바로 거절됩니다. 새 키를 회원에게 다시 전달해야 합니다.',
      variant: 'destructive',
      confirmLabel: '새로 발급',
      onConfirm: async () => {
        const result = await rotateMemberKeyAction({userId: member.id});
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        toast.success('새 키를 발급했습니다. 복사해서 전달하세요.');
        router.refresh();
      },
      onError: () => toast.error(failMessage),
    });

  return (
    <div className="gap-nemo-2 flex items-center">
      <Code className="max-w-48 truncate">{member.apiKey}</Code>
      <CopyButton value={member.apiKey}>
        {({copied, copy}) => (
          <Button
            variant="subtle"
            color="gray"
            size="xs"
            onClick={copy}
            aria-label={`${member.email} API 키 복사`}
          >
            {copied ? <CheckIcon /> : <CopyIcon />}
          </Button>
        )}
      </CopyButton>
      <Button variant="default" size="xs" onClick={rotate}>
        새로 발급
      </Button>
    </div>
  );
}

function StatusActions({member}: {member: MemberRow}) {
  const router = useRouter();
  if (member.isSelf) return <span className="text-text-dimmed text-body-sm">내 계정</span>;

  const change = async (status: 'active' | 'suspended') => {
    const result = await setMemberStatusAction({userId: member.id, status});
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(status === 'active' ? '승인했습니다.' : '정지했습니다.');
    router.refresh();
  };

  const suspend = () =>
    modals.confirm({
      title: `${member.email} 을 정지할까요?`,
      description:
        '바로 로그아웃되고, 이 회원이 만든 짧은 링크도 이동을 멈춥니다. 다시 승인하면 풀립니다.',
      variant: 'destructive',
      confirmLabel: '정지',
      onConfirm: () => change('suspended'),
      onError: () => toast.error(failMessage),
    });

  if (member.status === 'active')
    return (
      <Button variant="default" size="xs" onClick={suspend}>
        정지
      </Button>
    );
  return (
    <Button size="xs" onClick={() => change('active')}>
      {member.status === 'pending' ? '승인' : '다시 승인'}
    </Button>
  );
}

const columns: ColumnDef<MemberRow>[] = [
  {
    accessorKey: 'email',
    header: '회원',
    cell: ({row}) => (
      <div className="flex flex-col">
        <span className="text-label-md">{row.original.name}</span>
        <span className="text-label-xs text-text-dimmed">{row.original.email}</span>
      </div>
    ),
  },
  {
    accessorKey: 'status',
    header: '상태',
    cell: ({row}) =>
      row.original.isSuperAdmin ? (
        <Badge variant="outline" color="primary">
          관리자
        </Badge>
      ) : (
        <Badge variant="light" color={STATUS_COLOR[row.original.status]}>
          {STATUS_LABEL[row.original.status]}
        </Badge>
      ),
  },
  {
    accessorKey: 'createdAt',
    header: '가입일',
    cell: ({row}) => <span className="tabular-nums">{formatKstDate(row.original.createdAt)}</span>,
  },
  {
    accessorKey: 'linkCount',
    header: '링크',
    cell: ({row}) => <span className="tabular-nums">{formatNumber(row.original.linkCount)}</span>,
  },
  {
    id: 'key',
    header: 'API 키',
    enableSorting: false,
    cell: ({row}) => <KeyCell member={row.original} />,
  },
  {
    id: 'actions',
    header: '',
    enableSorting: false,
    cell: ({row}) => (
      <div className="flex justify-end">
        <StatusActions member={row.original} />
      </div>
    ),
  },
];

/** 슈퍼어드민: 회원 승인·정지, API 키 확인·복사·재발급 */
export function MemberTable({members}: {members: MemberRow[]}) {
  return (
    <DataTable columns={columns} data={members} pageSize={0} emptyMessage="회원이 없습니다." />
  );
}
