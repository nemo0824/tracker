'use client';

import {Button, toast} from '@nemo0824/ui';
import {useRouter} from 'next/navigation';

import {authClient} from '@/lib/auth-client';

/** 대기·정지 화면용 로그아웃 (앱 틀 밖이라 사용자 메뉴가 없다) */
export function LogoutButton() {
  const router = useRouter();
  const logout = async () => {
    const {error} = await authClient.signOut();
    if (error) {
      toast.error('로그아웃하지 못했습니다. 다시 시도해 주세요.');
      return;
    }
    router.replace('/login');
    router.refresh();
  };
  return (
    <Button variant="default" onClick={logout}>
      로그아웃
    </Button>
  );
}
