/** 서버 컴포넌트·서버 액션에서 로그인 사용자와 그 사이트를 얻는다 */
import {cache} from 'react';

import {headers} from 'next/headers';
import {notFound, redirect} from 'next/navigation';

import {getDb} from '@/db';

import {getAuth} from './auth';
import {canUseApp, getMemberStatus, isSuperAdmin, setMemberStatus} from './members';
import {ensureSite} from './sites';
import {hasRole, resolveWorkspace} from './team';

import type {MemberStatus} from './members';
import type {Site} from './sites';
import type {TeamRole} from './team';

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  status: MemberStatus;
  isSuperAdmin: boolean;
}

/**
 * 로그인 안 했으면 null. 한 요청 안에서는 한 번만 조회한다.
 * 상태는 세션 값이 아니라 DB 에서 매번 읽는다 (관리자가 방금 바꾼 상태가 바로 반영되게)
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const result = await getAuth().api.getSession({headers: await headers()});
  if (!result) return null;
  const status = await getMemberStatus(getDb(), result.user.id);
  if (!status) return null;
  return {
    id: result.user.id,
    name: result.user.name,
    email: result.user.email,
    status,
    isSuperAdmin: isSuperAdmin(result.user.email),
  };
});

/** 로그인 필수. 안 했으면 로그인 화면으로 (승인 여부는 보지 않는다 — 대기 화면용) */
export async function requireUser(): Promise<CurrentUser> {
  const current = await getCurrentUser();
  if (!current) redirect('/login');
  return current;
}

export interface SiteContext {
  user: CurrentUser;
  site: Site;
  role: TeamRole;
}

/**
 * 로그인 사용자가 들어갈 사이트와 역할. 화면은 이것으로 보여 줄 것을 고르고, 서버 액션은 requireRole 을 쓴다.
 * - 정지된 회원은 어디에도 못 들어간다
 * - 팀원(또는 회사 팀 도메인 자동 참여)이면 그 팀 사이트 — 회원 승인과 상관없이 역할만큼만
 * - 아니면 승인된 회원의 내 사이트(없으면 만든다). 승인 전이면 대기 화면
 * 가입 뒤에 슈퍼어드민으로 지정된 경우에도 링크가 동작하도록 active 로 맞춰 둔다
 */
export const requireSite = cache(async (): Promise<SiteContext> => {
  const current = await requireUser();
  const db = getDb();
  if (current.isSuperAdmin && current.status !== 'active') {
    await setMemberStatus(db, current.id, 'active');
    current.status = 'active';
  }
  if (current.status === 'suspended') redirect('/pending');
  const workspace = await resolveWorkspace(db, current.id);
  if (workspace) return {user: current, ...workspace};
  if (!canUseApp(current.status, current.isSuperAdmin)) redirect('/pending');
  const site = await ensureSite(db, current.id);
  return {user: current, site, role: 'owner'};
});

/**
 * 서버 액션의 권한 관문. 역할이 모자라면 {error} 를 돌려준다 → 액션은 그대로 {ok:false} 로 돌려보낸다.
 * 모든 서버 액션은 이것 또는 requireSuperAdmin 을 거친다 (__tests__/actionGuards.test.ts 가 검사)
 */
export async function requireRole(need: TeamRole): Promise<SiteContext | {error: string}> {
  const context = await requireSite();
  if (hasRole(context.role, need)) return context;
  return {
    error: need === 'owner' ? '사이트 주인만 할 수 있습니다.' : '보기 권한으로는 바꿀 수 없습니다.',
  };
}

/** 화면용: 역할이 모자라면 캠페인 목록으로 */
export async function requirePageRole(need: TeamRole): Promise<SiteContext> {
  const context = await requireSite();
  if (!hasRole(context.role, need)) redirect('/campaigns');
  return context;
}

/** 슈퍼어드민 전용. 아니면 화면이 있다는 것도 알리지 않게 404 */
export async function requireSuperAdmin(): Promise<CurrentUser> {
  const current = await requireUser();
  if (!current.isSuperAdmin) notFound();
  return current;
}
