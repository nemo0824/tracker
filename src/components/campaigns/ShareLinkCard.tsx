'use client';

import {useState} from 'react';

import {Button, Code, CopyButton, modals, toast} from '@nemo0824/ui';
import {CheckIcon, CopyIcon} from 'lucide-react';
import {useRouter} from 'next/navigation';

import {createShareLinkAction, revokeShareLinkAction} from '@/server/actions';

const failMessage = '처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';

/**
 * 공유 링크: 로그인 없이 이 캠페인 숫자만 보는 주소. 링크 수정·메모 같은 기능은 공유 화면에 없다.
 * 새 주소로 바꾸거나 끊으면 이전 주소는 바로 열리지 않는다
 */
export function ShareLinkCard({
  campaignId,
  shareUrl,
}: {
  campaignId: string;
  /** 지금 공유 중인 주소. 없으면 null */
  shareUrl: string | null;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  const create = async () => {
    setPending(true);
    try {
      const result = await createShareLinkAction({campaignId});
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success('공유 주소를 만들었습니다.');
      router.refresh();
    } catch {
      toast.error(failMessage);
    } finally {
      setPending(false);
    }
  };

  const confirmThen = (
    title: string,
    description: string,
    label: string,
    run: () => Promise<void>
  ) =>
    modals.confirm({
      title,
      description,
      variant: 'destructive',
      confirmLabel: label,
      onConfirm: run,
      onError: () => toast.error(failMessage),
    });

  const revoke = () =>
    confirmThen(
      '공유를 끊을까요?',
      '이 주소를 가진 사람은 더 이상 리포트를 볼 수 없습니다.',
      '끊기',
      async () => {
        const result = await revokeShareLinkAction({campaignId});
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        router.refresh();
      }
    );

  const rotate = () =>
    confirmThen(
      '새 주소로 바꿀까요?',
      '지금 주소는 바로 열리지 않게 됩니다. 새 주소를 다시 보내 주세요.',
      '바꾸기',
      create
    );

  if (!shareUrl) {
    return (
      <div className="gap-nemo-3 flex flex-col items-start">
        <p className="text-body-sm text-text-dimmed">
          로그인 없이 이 캠페인의 클릭·방문·전환만 볼 수 있는 주소를 만듭니다. 링크 수정·메모는
          보이지 않습니다.
        </p>
        <Button variant="light" onClick={create} loading={pending}>
          공유 주소 만들기
        </Button>
      </div>
    );
  }

  return (
    <div className="gap-nemo-3 flex flex-col">
      <div className="gap-nemo-2 flex items-center">
        <Code className="flex-1 truncate" aria-label="공유 주소">
          {shareUrl}
        </Code>
        <CopyButton value={shareUrl}>
          {({copied, copy}) => (
            <Button
              variant="default"
              size="sm"
              leftSection={copied ? <CheckIcon /> : <CopyIcon />}
              onClick={copy}
              aria-label="공유 주소 복사"
            >
              {copied ? '복사했습니다' : '복사'}
            </Button>
          )}
        </CopyButton>
      </div>
      <div className="gap-nemo-2 flex justify-end">
        <Button variant="subtle" size="sm" onClick={rotate} loading={pending}>
          새 주소로 바꾸기
        </Button>
        <Button variant="subtle" color="accent" size="sm" onClick={revoke}>
          공유 끊기
        </Button>
      </div>
    </div>
  );
}
