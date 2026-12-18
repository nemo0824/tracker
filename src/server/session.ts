/** 서버 컴포넌트·서버 액션에서 로그인 사용자와 그 사이트를 얻는다 */
import {cache} from 'react';

import {headers} from 'next/headers';
import {notFound, redirect} from 'next/navigation';

import {getDb} from '@/db';

import {getAuth} from './auth';
import {canUseApp, getMemberStatus, isSuperAdmin, setMemberStatus} from './members';
import {ensureSite} from './sites';

import type {MemberStatus} from './members';
import type {Site} from './sites';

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

/**
 * 링크·키를 쓰는 모든 화면·서버 액션의 관문. 승인 전·정지면 대기 화면으로.
 * 가입 뒤에 슈퍼어드민으로 지정된 경우에도 링크가 동작하도록 active 로 맞춰 둔다
 */
export const requireSite = cache(async (): Promise<{user: CurrentUser; site: Site}> => {
  const current = await requireUser();
  if (current.isSuperAdmin && current.status !== 'active') {
    await setMemberStatus(getDb(), current.id, 'active');
    current.status = 'active';
  }
  if (!canUseApp(current.status, current.isSuperAdmin)) redirect('/pending');
  const site = await ensureSite(getDb(), current.id);
  return {user: current, site};
});

/** 슈퍼어드민 전용. 아니면 화면이 있다는 것도 알리지 않게 404 */
export async function requireSuperAdmin(): Promise<CurrentUser> {
  const current = await requireUser();
  if (!current.isSuperAdmin) notFound();
  return current;
}
