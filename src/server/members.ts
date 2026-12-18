/**
 * 회원 관리 (슈퍼어드민 전용 기능의 서버 로직).
 * - 슈퍼어드민 = 서버 환경변수 SUPER_ADMIN_ID 의 아이디 계정 하나 (내부 이메일 `아이디@admin.invalid`).
 *   그 계정은 서버가 시작할 때 ensureSuperAdmin 이 만든다. 웹 가입은 이 도메인을 막으므로 남이 먼저 가로챌 수 없다
 * - 가입 = pending, 승인 = active, 정지 = suspended(세션 삭제 + 짧은 링크 이동 중단)
 */
import {hashPassword} from 'better-auth/crypto';
import {desc, eq, sql} from 'drizzle-orm';
import {randomUUID} from 'node:crypto';

import {account, links, session, sites, user} from '@/db/schema';
import {ADMIN_ID_PATTERN, adminEmail} from '@/lib/adminAccount';

import {ensureSite, rotateApiKey} from './sites';

import type {Db} from '@/db';

export type MemberStatus = 'pending' | 'active' | 'suspended';

/** 이 이메일이 슈퍼어드민 계정인가 (환경변수 아이디의 내부 이메일과 같을 때만) */
export function isSuperAdmin(
  email: string,
  adminId: string | undefined = process.env.SUPER_ADMIN_ID
): boolean {
  if (!adminId || !ADMIN_ID_PATTERN.test(adminId.trim().toLowerCase())) return false;
  return email.trim().toLowerCase() === adminEmail(adminId);
}

export const MIN_ADMIN_PASSWORD_LENGTH = 8;

/**
 * 서버 시작 때 한 번: 슈퍼어드민 계정이 없으면 만든다 (src/instrumentation.ts).
 * 이미 있으면 비밀번호를 건드리지 않는다 — 환경변수 비밀번호는 "처음 만들 때"만 쓴다.
 * 웹 가입 훅(예약 도메인 차단)을 거치지 않도록 better-auth 와 같은 방식으로 직접 넣는다
 */
export async function ensureSuperAdmin(
  db: Db,
  adminId: string | undefined,
  password: string | undefined
): Promise<'created' | 'exists' | 'skipped'> {
  const id = adminId?.trim().toLowerCase();
  if (!id || !ADMIN_ID_PATTERN.test(id)) return 'skipped';
  const email = adminEmail(id);

  const [existing] = await db.select({id: user.id}).from(user).where(eq(user.email, email));
  if (existing) {
    await setMemberStatus(db, existing.id, 'active');
    return 'exists';
  }
  if (!password || password.length < MIN_ADMIN_PASSWORD_LENGTH) return 'skipped';

  const userId = randomUUID();
  const hashed = await hashPassword(password);
  await db.transaction(async (tx) => {
    await tx.insert(user).values({id: userId, name: id, email, status: 'active'});
    await tx.insert(account).values({
      id: randomUUID(),
      userId,
      accountId: userId,
      providerId: 'credential',
      password: hashed,
    });
  });
  await ensureSite(db, userId);
  return 'created';
}

/** 앱(링크·키)을 쓸 수 있는가. 슈퍼어드민은 상태와 무관하게 쓴다 */
export function canUseApp(status: MemberStatus, superAdmin: boolean): boolean {
  return superAdmin || status === 'active';
}

export async function getMemberStatus(db: Db, userId: string): Promise<MemberStatus | null> {
  const [row] = await db.select({status: user.status}).from(user).where(eq(user.id, userId));
  return row?.status ?? null;
}

export interface Member {
  id: string;
  name: string;
  email: string;
  status: MemberStatus;
  createdAt: Date;
  siteId: string | null;
  apiKey: string | null;
  linkCount: number;
}

/** 관리자 화면 목록: 승인 대기를 맨 위, 그다음 최근 가입 순 */
export async function listMembers(db: Db): Promise<Member[]> {
  const rows = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      status: user.status,
      createdAt: user.createdAt,
      siteId: sites.id,
      apiKey: sites.apiKey,
    })
    .from(user)
    .leftJoin(sites, eq(sites.ownerId, user.id))
    .orderBy(sql`case when ${user.status} = 'pending' then 0 else 1 end`, desc(user.createdAt));

  const counts = await db
    .select({siteId: links.siteId, count: sql<number>`count(*)`.mapWith(Number)})
    .from(links)
    .groupBy(links.siteId);

  return rows.map((row) => ({
    ...row,
    linkCount: counts.find((c) => c.siteId === row.siteId)?.count ?? 0,
  }));
}

/**
 * 상태 변경. 정지하면 그 사람의 로그인 세션을 모두 지운다 (세션이 30일이라 지우지 않으면 계속 쓸 수 있음).
 * 없는 회원이면 false
 */
export async function setMemberStatus(
  db: Db,
  userId: string,
  status: MemberStatus
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const updated = await tx
      .update(user)
      .set({status, updatedAt: new Date()})
      .where(eq(user.id, userId))
      .returning({id: user.id});
    if (!updated.length) return false;
    if (status === 'suspended') await tx.delete(session).where(eq(session.userId, userId));
    return true;
  });
}

/** 관리자가 회원의 API 키를 새로 발급한다. 이전 키는 바로 무효. 사이트가 없으면 null */
export async function rotateMemberKey(db: Db, userId: string): Promise<string | null> {
  const [site] = await db.select({id: sites.id}).from(sites).where(eq(sites.ownerId, userId));
  if (!site) return null;
  return rotateApiKey(db, userId);
}
