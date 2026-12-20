'use client';

import {Anchor, Breadcrumbs, DashboardShell, toast, type DashboardNavItem} from '@nemo0824/ui';
import {ChartColumnIcon, MegaphoneIcon, SettingsIcon, UsersIcon} from 'lucide-react';
import Link from 'next/link';
import {usePathname, useRouter} from 'next/navigation';

import {APP_NAME} from '@/app-config';
import {TrackerMark} from '@/components/auth/AuthLogo';
import {authClient} from '@/lib/auth-client';

import {ThemeToggle} from './ThemeToggle';

const nav: DashboardNavItem[] = [
  {label: '캠페인', href: '/campaigns', icon: <MegaphoneIcon />},
  {label: '방문 분석', href: '/analytics', icon: <ChartColumnIcon />},
];

// 사이트 주인에게만 보이는 메뉴 (화면도 서버에서 주인만 통과시킨다)
const settingsNav: DashboardNavItem = {label: '설정', href: '/settings', icon: <SettingsIcon />};

// 슈퍼어드민에게만 보이는 메뉴 (화면 자체도 서버에서 다시 막는다)
const adminNav: DashboardNavItem = {label: '회원 관리', href: '/admin', icon: <UsersIcon />};

function labelFor(pathname: string, items: DashboardNavItem[]) {
  if (pathname === '/campaigns/new') return '새 캠페인';
  return items.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    ?.label;
}

/** 로그인 이후 공통 틀. 로그아웃하면 쿠키를 지우고 로그인 화면으로 (이전 계정 화면이 남지 않게 새로고침) */
export function AppFrame({
  user,
  siteName,
  roleLabel,
  isSuperAdmin,
  children,
}: {
  user: {name: string; email: string};
  siteName: string;
  /** 팀원이면 '편집'·'보기', 주인이면 null */
  roleLabel: string | null;
  isSuperAdmin: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const items = [...nav, ...(roleLabel ? [] : [settingsNav]), ...(isSuperAdmin ? [adminNav] : [])];
  const current = labelFor(pathname, items);

  const handleLogout = async () => {
    const {error} = await authClient.signOut();
    if (error) {
      toast.error('로그아웃하지 못했습니다. 다시 시도해 주세요.');
      return;
    }
    router.replace('/login');
    router.refresh();
  };

  return (
    <DashboardShell
      nav={items}
      activeHref={pathname}
      user={user}
      onLogout={handleLogout}
      linkComponent={Link}
      headerActions={<ThemeToggle />}
      brand={
        <>
          <TrackerMark size={22} className="shrink-0" />
          <span className="ml-nemo-3 truncate">{APP_NAME}</span>
          <span className="text-body-sm text-text-dimmed ml-nemo-3 truncate">
            {roleLabel ? `${siteName} · ${roleLabel}` : siteName}
          </span>
        </>
      }
      // 접힌 사이드바(64px)에는 로고만 — 이름·사이트명이 좁은 칸에 끼지 않게
      brandCollapsed={<TrackerMark size={22} />}
      breadcrumb={
        <Breadcrumbs>
          <Anchor asChild>
            <Link href="/campaigns">홈</Link>
          </Anchor>
          {current ? <span>{current}</span> : null}
        </Breadcrumbs>
      }
    >
      {children}
    </DashboardShell>
  );
}
