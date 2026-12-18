import {EmptyState} from '@nemo0824/ui';
import {BanIcon, ClockIcon} from 'lucide-react';
import {redirect} from 'next/navigation';

import {LogoutButton} from '@/components/auth/LogoutButton';
import {canUseApp} from '@/server/members';
import {requireUser} from '@/server/session';

export const metadata = {title: '승인 대기'};
export const dynamic = 'force-dynamic';

/** 가입했지만 아직 승인 전(또는 정지)인 회원이 보는 화면. 승인되면 캠페인으로 */
export default async function PendingPage() {
  const current = await requireUser();
  if (canUseApp(current.status, current.isSuperAdmin)) redirect('/campaigns');
  const suspended = current.status === 'suspended';

  return (
    <main className="p-nemo-4 flex min-h-screen items-center justify-center">
      <EmptyState
        icon={suspended ? <BanIcon className="size-10" /> : <ClockIcon className="size-10" />}
        title={suspended ? '사용이 정지된 계정입니다' : '관리자 승인을 기다리고 있습니다'}
        titleAs="h1"
        description={
          suspended
            ? '관리자에게 문의해 주세요.'
            : `${current.email} 로 가입했습니다. 관리자가 승인하면 링크를 만들 수 있고 API 키가 발급됩니다.`
        }
        action={<LogoutButton />}
      />
    </main>
  );
}
