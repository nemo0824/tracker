'use client';

import {useState} from 'react';

import {Alert, Button, SegmentedControl, modals, toast} from '@nemo0824/ui';
import {useRouter} from 'next/navigation';

import {changeTeamMemberAction, setTeamDomainAction} from '@/server/actions';

const failMessage = '처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';

export interface TeamState {
  /** 지금 열려 있는 팀 도메인. 닫혀 있으면 null */
  domain: string | null;
  /** 주인 구글 계정의 회사 도메인(구글 워크스페이스). 개인 Gmail 이면 null → 팀을 열 수 없다 */
  ownerDomain: string | null;
  members: Array<{
    userId: string;
    name: string;
    email: string;
    role: 'owner' | 'editor' | 'viewer';
  }>;
}

/**
 * 팀: 회사 구글 계정으로 로그인한 사람을 '보기' 팀원으로 자동으로 받는다.
 * 도메인은 입력받지 않고 주인 자신의 회사 도메인만 쓴다 (서버도 같은 규칙으로 다시 막는다)
 */
export function TeamSection({team}: {team: TeamState}) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);

  const run = async (key: string, action: () => Promise<{ok: boolean; error?: string}>) => {
    setPending(key);
    try {
      const result = await action();
      if (!result.ok) {
        toast.error(result.error ?? failMessage);
        return;
      }
      router.refresh();
    } catch {
      toast.error(failMessage);
    } finally {
      setPending(null);
    }
  };

  const remove = (member: TeamState['members'][number]) =>
    modals.confirm({
      title: `${member.name} 님을 팀에서 내보낼까요?`,
      description:
        '바로 로그아웃되고, 같은 회사 계정으로 다시 로그인해도 자동으로 들어오지 않습니다.',
      variant: 'destructive',
      confirmLabel: '내보내기',
      onConfirm: async () => {
        const result = await changeTeamMemberAction({userId: member.userId, next: 'removed'});
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        router.refresh();
      },
      onError: () => toast.error(failMessage),
    });

  const others = team.members.filter((m) => m.role !== 'owner');

  return (
    <div className="gap-nemo-4 flex flex-col">
      {team.domain ? (
        <Alert color="success">
          @{team.domain} 구글 계정으로 로그인하면 승인 없이 &lsquo;보기&rsquo; 팀원으로 들어옵니다.
          캠페인을 만들어야 하는 사람은 아래에서 &lsquo;편집&rsquo;으로 바꿔 주세요.
        </Alert>
      ) : team.ownerDomain ? (
        <p className="text-body-sm text-text-dimmed">
          열면 @{team.ownerDomain} 구글 계정으로 로그인한 사람이 승인 없이 숫자를 볼 수 있습니다.
          설정·API 키는 주인만 봅니다.
        </p>
      ) : (
        <Alert color="warning">
          회사 구글 계정(구글 워크스페이스)으로 로그인한 주인만 팀을 열 수 있습니다. 개인 Gmail
          계정은 회사 소속을 확인할 수 없어서입니다.
        </Alert>
      )}

      <div>
        {team.domain ? (
          <Button
            variant="default"
            loading={pending === 'domain'}
            onClick={() => run('domain', () => setTeamDomainAction({enabled: false}))}
          >
            자동 참여 닫기
          </Button>
        ) : (
          <Button
            disabled={!team.ownerDomain}
            loading={pending === 'domain'}
            onClick={() => run('domain', () => setTeamDomainAction({enabled: true}))}
          >
            {team.ownerDomain ? `@${team.ownerDomain} 팀 열기` : '팀 열기'}
          </Button>
        )}
      </div>

      {others.length === 0 ? (
        <p className="text-body-sm text-text-dimmed">아직 들어온 팀원이 없습니다.</p>
      ) : (
        <ul className="divide-border-default border-border-default divide-y rounded-md border">
          {others.map((member) => (
            <li
              key={member.userId}
              className="gap-nemo-3 px-nemo-4 py-nemo-3 flex flex-wrap items-center justify-between"
            >
              <div className="flex min-w-0 flex-col">
                <span className="text-label-md truncate">{member.name}</span>
                <span className="text-label-xs text-text-dimmed truncate">{member.email}</span>
              </div>
              <div className="gap-nemo-2 flex items-center">
                <SegmentedControl
                  aria-label={`${member.name} 역할`}
                  size="sm"
                  value={member.role}
                  disabled={pending === member.userId}
                  onChange={(value) => {
                    const next = value === 'editor' ? 'editor' : 'viewer';
                    void run(member.userId, () =>
                      changeTeamMemberAction({userId: member.userId, next})
                    );
                  }}
                  data={[
                    {label: '보기', value: 'viewer'},
                    {label: '편집', value: 'editor'},
                  ]}
                />
                <Button variant="subtle" color="accent" size="sm" onClick={() => remove(member)}>
                  내보내기
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
