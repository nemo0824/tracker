/** 팀(회사 구글 계정 자동 참여·역할) 통합 테스트: 실제 마이그레이션을 적용한 메모리 PGlite 위에서 */
import {and, eq} from 'drizzle-orm';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

import {account, session, siteMembers, sites, user} from '@/db/schema';
import {createTestDb, seedUser} from '@/test/db';

import {ensureSite} from '../sites';
import {
  changeTeamMember,
  hasRole,
  hostedDomainFromIdToken,
  listTeam,
  resolveWorkspace,
  setTeamDomain,
} from '../team';

import type {Db} from '@/db';

let db: Db;
let close: () => Promise<void>;

beforeEach(async () => {
  ({db, close} = await createTestDb());
});
afterEach(async () => {
  await close();
});

/** 구글이 주는 id 토큰 모양 (서명 부분은 검사하지 않으므로 아무 값) */
function idToken(claims: Record<string, unknown>): string {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({alg: 'RS256'})}.${encode(claims)}.signature`;
}

/** 구글로 가입한 회원 (사이트 없음 — 가입 때 사이트를 만들지 않는다) */
async function googleUser(id: string, email: string, claims: Record<string, unknown>) {
  await db.insert(user).values({id, name: id, email, status: 'pending'});
  await db.insert(account).values({
    id: `acc-${id}`,
    accountId: `sub-${id}`,
    providerId: 'google',
    userId: id,
    idToken: idToken(claims),
  });
}

/** 주인: 회사 구글 계정 + 사이트 */
async function owner(id = 'owner', domain = 'example.com') {
  const site = await seedUser(db, id);
  await db.insert(account).values({
    id: `acc-${id}`,
    accountId: `sub-${id}`,
    providerId: 'google',
    userId: id,
    idToken: idToken({email: `${id}@${domain}`, email_verified: true, hd: domain}),
  });
  return site;
}

const MATE = {email_verified: true, hd: 'example.com'};

describe('역할 순서', () => {
  it('owner ⊃ editor ⊃ viewer', () => {
    expect(hasRole('owner', 'editor')).toBe(true);
    expect(hasRole('editor', 'editor')).toBe(true);
    expect(hasRole('viewer', 'editor')).toBe(false);
    expect(hasRole('editor', 'owner')).toBe(false);
  });
});

describe('id 토큰의 회사 도메인(hd)', () => {
  it('확인된 이메일 + hd 가 있을 때만 읽는다', () => {
    expect(hostedDomainFromIdToken(idToken({email_verified: true, hd: 'Example.com'}))).toBe(
      'example.com'
    );
    expect(hostedDomainFromIdToken(idToken({email_verified: false, hd: 'example.com'}))).toBeNull();
    // 개인 Gmail 은 hd 가 없다
    expect(hostedDomainFromIdToken(idToken({email_verified: true}))).toBeNull();
    expect(hostedDomainFromIdToken('망가진.토큰')).toBeNull();
    expect(hostedDomainFromIdToken(null)).toBeNull();
  });
});

describe('팀 도메인 자동 참여', () => {
  it('주인이 팀을 열면 같은 회사 구글 계정은 승인 없이 보기 팀원이 된다', async () => {
    const site = await owner();
    expect(await setTeamDomain(db, site.id, 'owner', true)).toBe('ok');
    await googleUser('mate', 'mate@example.com', MATE);

    const workspace = await resolveWorkspace(db, 'mate');
    expect(workspace?.site.id).toBe(site.id);
    expect(workspace?.role).toBe('viewer');
    // 회원 상태(승인 대기)는 그대로 — 자기 사이트로 링크를 만들 권한은 생기지 않는다
    const [row] = await db.select({status: user.status}).from(user).where(eq(user.id, 'mate'));
    expect(row?.status).toBe('pending');
    // 두 번째 요청도 같은 답 (행이 하나만)
    expect((await resolveWorkspace(db, 'mate'))?.role).toBe('viewer');
    expect(await listTeam(db, site.id)).toHaveLength(2);
  });

  it('이메일 끝이 같아도 구글이 확인한 hd 가 없으면 들어오지 못한다', async () => {
    const site = await owner();
    await setTeamDomain(db, site.id, 'owner', true);
    await googleUser('fake', 'fake@example.com', {email_verified: true});
    expect(await resolveWorkspace(db, 'fake')).toBeNull();
  });

  it('다른 회사 계정·팀을 열지 않은 사이트에는 들어오지 못한다', async () => {
    const site = await owner();
    await googleUser('other', 'x@other.com', {email_verified: true, hd: 'other.com'});
    await googleUser('mate', 'mate@example.com', MATE);
    expect(await resolveWorkspace(db, 'mate')).toBeNull();
    await setTeamDomain(db, site.id, 'owner', true);
    expect(await resolveWorkspace(db, 'other')).toBeNull();
  });

  it('내보낸 팀원은 로그아웃되고, 다시 로그인해도 자동으로 들어오지 않는다', async () => {
    const site = await owner();
    await setTeamDomain(db, site.id, 'owner', true);
    await googleUser('mate', 'mate@example.com', MATE);
    await resolveWorkspace(db, 'mate');
    await db.insert(session).values({
      id: 's1',
      token: 't1',
      userId: 'mate',
      expiresAt: new Date(Date.now() + 60_000),
    });

    expect(await changeTeamMember(db, site.id, 'mate', 'removed')).toBe(true);
    expect(await db.select().from(session).where(eq(session.userId, 'mate'))).toHaveLength(0);
    expect(await resolveWorkspace(db, 'mate')).toBeNull();
    expect(await listTeam(db, site.id)).toHaveLength(1);
  });

  it('편집으로 올리면 그 역할로 들어온다. 주인 행은 바꿀 수 없다', async () => {
    const site = await owner();
    await setTeamDomain(db, site.id, 'owner', true);
    await googleUser('mate', 'mate@example.com', MATE);
    await resolveWorkspace(db, 'mate');

    expect(await changeTeamMember(db, site.id, 'mate', 'editor')).toBe(true);
    expect((await resolveWorkspace(db, 'mate'))?.role).toBe('editor');
    expect(await changeTeamMember(db, site.id, 'owner', 'viewer')).toBe(false);
    expect((await resolveWorkspace(db, 'owner'))?.role).toBe('owner');
  });

  it('팀원이 승인돼 자기 사이트가 생겨도 팀 사이트가 먼저다', async () => {
    const site = await owner();
    await setTeamDomain(db, site.id, 'owner', true);
    await googleUser('mate', 'mate@example.com', MATE);
    await resolveWorkspace(db, 'mate');
    // 슈퍼어드민 승인 → ensureSite 로 자기 사이트가 생긴 상황
    await ensureSite(db, 'mate');
    expect((await resolveWorkspace(db, 'mate'))?.site.id).toBe(site.id);
  });
});

describe('팀 도메인 정하기', () => {
  it('주인 자신의 회사 도메인으로만 열린다 (개인 Gmail 주인은 못 연다)', async () => {
    const site = await seedUser(db, 'solo');
    await db.insert(account).values({
      id: 'acc-solo',
      accountId: 'sub-solo',
      providerId: 'google',
      userId: 'solo',
      idToken: idToken({email: 'solo@gmail.com', email_verified: true}),
    });
    expect(await setTeamDomain(db, site.id, 'solo', true)).toBe('no-hosted-domain');
    const [row] = await db.select({d: sites.teamDomain}).from(sites).where(eq(sites.id, site.id));
    expect(row?.d).toBeNull();
  });

  it('같은 회사 도메인을 두 사이트가 가질 수 없다', async () => {
    const first = await owner('owner', 'example.com');
    const second = await owner('owner2', 'example.com');
    expect(await setTeamDomain(db, first.id, 'owner', true)).toBe('ok');
    expect(await setTeamDomain(db, second.id, 'owner2', true)).toBe('taken');
  });

  it('닫으면 새로 오는 사람은 안 들어오고, 이미 들어온 팀원은 남는다', async () => {
    const site = await owner();
    await setTeamDomain(db, site.id, 'owner', true);
    await googleUser('mate', 'mate@example.com', MATE);
    await resolveWorkspace(db, 'mate');
    await setTeamDomain(db, site.id, 'owner', false);
    await googleUser('late', 'late@example.com', MATE);

    expect((await resolveWorkspace(db, 'mate'))?.role).toBe('viewer');
    expect(await resolveWorkspace(db, 'late')).toBeNull();
  });
});

describe('사이트 주인 행', () => {
  it('사이트를 만들면 주인 행이 같이 생긴다', async () => {
    const site = await seedUser(db, 'someone');
    const [row] = await db
      .select({role: siteMembers.role})
      .from(siteMembers)
      .where(and(eq(siteMembers.siteId, site.id), eq(siteMembers.userId, 'someone')));
    expect(row?.role).toBe('owner');
  });
});
