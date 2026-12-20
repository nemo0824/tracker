import {AppFrame} from '@/components/app/AppFrame';
import {requireSite} from '@/server/session';
import {ROLE_LABEL} from '@/server/team';

export const dynamic = 'force-dynamic';

/** 로그인 이후 화면의 공통 골격. 로그인 안 했으면 requireSite 가 /login 으로 보낸다 */
export default async function AppLayout({children}: {children: React.ReactNode}) {
  const {user, site, role} = await requireSite();
  return (
    <AppFrame
      user={{name: user.name, email: user.email}}
      siteName={site.name}
      // 주인이 아니면 사이트 이름 옆에 역할을 보이고, 설정 메뉴를 숨긴다
      roleLabel={role === 'owner' ? null : ROLE_LABEL[role]}
      isSuperAdmin={user.isSuperAdmin}
    >
      {children}
    </AppFrame>
  );
}
