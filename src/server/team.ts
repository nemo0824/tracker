/**
 * 팀(사이트 하나를 여러 사람이 같이 보기).
 *
 * - 역할: owner(주인) > editor(캠페인·링크 수정) > viewer(보기만). removed 는 내보낸 팀원
 * - 자동 참여: 사이트에 팀 도메인(예: example.com)이 있으면, 그 회사 구글 계정으로 로그인한 사람은 viewer 로 붙는다.
 *   회사 소속 여부는 이메일 글자가 아니라 구글이 서명해 준 id 토큰의 hd(회사 도메인) 값으로만 판단한다.
 *   id 토큰은 서버가 구글 토큰 주소에서 직접 받아 저장한 것이라 회원이 고칠 수 없다
 * - 팀 도메인은 주인 자신의 hd 로만 정할 수 있다 → 남이 우리 회사 도메인을 먼저 가로챌 수 없다
 * - 자동 참여는 사이트 "보기 권한"만 준다. 회원 상태(승인 대기 등)는 바꾸지 않는다
 */
import {and, asc, eq, ne} from 'drizzle-orm';

import {account, session, siteMembers, sites, user} from '@/db/schema';

import type {Site} from './sites';
import type {Db} from '@/db';

export const TEAM_ROLES = ['owner', 'editor', 'viewer'] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];

const RANK: Record<TeamRole, number> = {viewer: 1, editor: 2, owner: 3};

/** role 이 need 이상인가 (owner ⊃ editor ⊃ viewer) */
export function hasRole(role: TeamRole, need: TeamRole): boolean {
  return RANK[role] >= RANK[need];
}

export const ROLE_LABEL: Record<TeamRole, string> = {owner: '주인', editor: '편집', viewer: '보기'};

/** id 토큰(JWT) 가운데 조각을 읽는다. 서명 검사는 하지 않는다 — 우리 서버가 구글에서 직접 받은 값만 넣는다 */
function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const part = token.split('.')[1];
  if (!part) return null;
  try {
    const json: unknown = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
    return json && typeof json === 'object' ? (json as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** 구글이 확인해 준 회사 도메인(hd). 개인 Gmail·확인 안 된 이메일이면 null */
export function hostedDomainFromIdToken(idToken: string | null | undefined): string | null {
  if (!idToken) return null;
  const claims = decodeJwtPayload(idToken);
  if (!claims) return null;
  const verified = claims.email_verified === true || claims.email_verified === 'true';
  const hd = typeof claims.hd === 'string' ? claims.hd.trim().toLowerCase() : '';
  return verified && hd ? hd : null;
}

/** 이 회원의 구글 계정 회사 도메인. 구글로 로그인한 적이 없으면 null */
export async function googleHostedDomain(db: Db, userId: string): Promise<string | null> {
  const [row] = await db
    .select({idToken: account.idToken})
    .from(account)
    .where(and(eq(account.userId, userId), eq(account.providerId, 'google')))
    .limit(1);
  return hostedDomainFromIdToken(row?.idToken);
}

export interface Workspace {
  site: Site;
  role: TeamRole;
}

/**
 * 이 회원이 들어갈 사이트와 역할. 없으면 null (→ 호출한 쪽이 자기 사이트를 만들거나 대기 화면으로).
 * 순서: 팀원(editor·viewer)으로 속한 사이트 → 내 사이트(owner) → 팀 도메인 자동 참여
 */
export async function resolveWorkspace(db: Db, userId: string): Promise<Workspace | null> {
  const rows = await db
    .select({site: sites, role: siteMembers.role})
    .from(siteMembers)
    .innerJoin(sites, eq(siteMembers.siteId, sites.id))
    .where(and(eq(siteMembers.userId, userId), ne(siteMembers.role, 'removed')))
    .orderBy(asc(siteMembers.createdAt));

  // 회사 팀에 들어간 사람은 팀 사이트가 먼저 (승인받아 자기 빈 사이트가 생겨도 팀 화면을 잃지 않게)
  const team = rows.find((r) => r.role === 'editor' || r.role === 'viewer');
  if (team) return {site: team.site, role: team.role as TeamRole};
  const owned = rows.find((r) => r.role === 'owner');
  if (owned) return {site: owned.site, role: 'owner'};

  return joinByDomain(db, userId);
}

/** 팀 도메인이 내 회사 도메인과 같은 사이트가 있으면 viewer 로 붙는다. 내보낸 적이 있으면 다시 붙지 않는다 */
async function joinByDomain(db: Db, userId: string): Promise<Workspace | null> {
  const hd = await googleHostedDomain(db, userId);
  if (!hd) return null;
  const [site] = await db
    .select()
    .from(sites)
    .where(and(eq(sites.teamDomain, hd), ne(sites.ownerId, userId)))
    .limit(1);
  if (!site) return null;

  const inserted = await db
    .insert(siteMembers)
    .values({siteId: site.id, userId, role: 'viewer'})
    .onConflictDoNothing()
    .returning({role: siteMembers.role});
  // 이미 행이 있었다 = removed (위에서 활성 행은 걸러졌다) → 다시 들이지 않는다
  if (inserted.length === 0) return null;
  return {site, role: 'viewer'};
}

export type SetTeamDomainResult = 'ok' | 'no-hosted-domain' | 'taken';

/**
 * 팀 열기(enabled) = 사이트 팀 도메인을 주인 자신의 회사 도메인으로. 닫기 = 비움.
 * 닫아도 이미 들어온 팀원은 남는다 (내보내기는 따로)
 */
export async function setTeamDomain(
  db: Db,
  siteId: string,
  ownerId: string,
  enabled: boolean
): Promise<SetTeamDomainResult> {
  if (!enabled) {
    await db.update(sites).set({teamDomain: null}).where(eq(sites.id, siteId));
    return 'ok';
  }
  const hd = await googleHostedDomain(db, ownerId);
  if (!hd) return 'no-hosted-domain';
  const [taken] = await db
    .select({id: sites.id})
    .from(sites)
    .where(and(eq(sites.teamDomain, hd), ne(sites.id, siteId)))
    .limit(1);
  if (taken) return 'taken';
  try {
    await db.update(sites).set({teamDomain: hd}).where(eq(sites.id, siteId));
  } catch {
    // 동시에 두 사이트가 같은 도메인을 잡으면 유니크 제약이 막는다
    return 'taken';
  }
  return 'ok';
}

export interface TeamMember {
  userId: string;
  name: string;
  email: string;
  role: TeamRole;
  joinedAt: Date;
}

/** 사이트 팀원 목록 (주인 먼저, 내보낸 사람 제외) */
export async function listTeam(db: Db, siteId: string): Promise<TeamMember[]> {
  const rows = await db
    .select({
      userId: siteMembers.userId,
      name: user.name,
      email: user.email,
      role: siteMembers.role,
      joinedAt: siteMembers.createdAt,
    })
    .from(siteMembers)
    .innerJoin(user, eq(siteMembers.userId, user.id))
    .where(and(eq(siteMembers.siteId, siteId), ne(siteMembers.role, 'removed')))
    .orderBy(asc(siteMembers.createdAt));
  return rows
    .map((r) => ({...r, role: r.role as TeamRole}))
    .sort((a, b) => RANK[b.role] - RANK[a.role] || a.joinedAt.getTime() - b.joinedAt.getTime());
}

/**
 * 팀원 역할 바꾸기(editor·viewer) 또는 내보내기(removed). 주인 행은 건드리지 않는다.
 * 내보내면 그 사람의 로그인도 끊는다 (열려 있던 화면에서 계속 보지 못하게)
 */
export async function changeTeamMember(
  db: Db,
  siteId: string,
  userId: string,
  next: 'editor' | 'viewer' | 'removed'
): Promise<boolean> {
  const updated = await db
    .update(siteMembers)
    .set({role: next})
    .where(
      and(
        eq(siteMembers.siteId, siteId),
        eq(siteMembers.userId, userId),
        ne(siteMembers.role, 'owner'),
        ne(siteMembers.role, 'removed')
      )
    )
    .returning({userId: siteMembers.userId});
  if (updated.length === 0) return false;
  if (next === 'removed') await db.delete(session).where(eq(session.userId, userId));
  return true;
}
