import {AppFrame} from '@/components/app/AppFrame';
import {requireSite} from '@/server/session';

export const dynamic = 'force-dynamic';

/** 로그인 이후 화면의 공통 골격. 로그인 안 했으면 requireSite 가 /login 으로 보낸다 */
export default async function AppLayout({children}: {children: React.ReactNode}) {
  const {user, site} = await requireSite();
  return (
    <AppFrame
      user={{name: user.name, email: user.email}}
      siteName={site.name}
      isSuperAdmin={user.isSuperAdmin}
    >
      {children}
    </AppFrame>
  );
}
