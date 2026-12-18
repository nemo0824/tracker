/** 회원 승인·정지 통합 테스트: 실제 마이그레이션을 적용한 메모리 PGlite 위에서 */
import {eq} from 'drizzle-orm';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {links, session, sites, user, utmPresets} from '@/db/schema';
import {loginEmailFrom} from '@/lib/adminAccount';
import {createTestDb, seedUser} from '@/test/db';

import {createAuth} from '../auth';
import {createCampaignWithLinks} from '../campaigns';
import {
  canUseApp,
  ensureSuperAdmin,
  isSuperAdmin,
  listMembers,
  rotateMemberKey,
  setMemberStatus,
} from '../members';
import {handleRedirect} from '../redirect/handler';

import type {Db} from '@/db';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

let db: Db;
let close: () => Promise<void>;

beforeEach(async () => {
  ({db, close} = await createTestDb());
  vi.stubEnv('SUPER_ADMIN_ID', 'boss');
  // 회원 가입 흐름은 이메일 API 로 흉내 낸다 (운영에선 구글로만 — googleAuth.test.ts)
  vi.stubEnv('TEST_EMAIL_AUTH', '1');
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await close();
});

async function signUp(email: string, extra: Record<string, string> = {}) {
  const auth = createAuth(db);
  await auth.api.signUpEmail({
    body: {name: email, email, password: 'password123', ...extra},
  });
  const [row] = await db.select().from(user).where(eq(user.email, email));
  return row!;
}

/** 사이트에 링크 1개를 만들고, 그 짧은 링크를 여는 함수를 돌려준다 */
async function makeLinkOpener(siteId: string) {
  const presets = await db.select().from(utmPresets).where(eq(utmPresets.siteId, siteId));
  const result = await createCampaignWithLinks(db, siteId, {
    name: '테스트',
    destination: 'https://example.com',
    presetIds: [presets[0]!.id],
  });
  if (!result.ok) throw new Error('campaign');
  const [link] = await db.select().from(links).where(eq(links.campaignId, result.campaignId));
  const code = link!.code;
  return () =>
    handleRedirect(
      db,
      new Request(`http://localhost/r/${code}`, {headers: {'user-agent': IPHONE}}),
      code,
      {salt: 's'}
    );
}

describe('슈퍼어드민 판정', () => {
  it('환경변수 아이디의 내부 이메일(아이디@admin.invalid)만 관리자', () => {
    expect(isSuperAdmin('boss@admin.invalid', 'boss')).toBe(true);
    expect(isSuperAdmin('BOSS@admin.invalid ', 'Boss')).toBe(true);
    // 아이디가 같아도 진짜 메일 주소면 관리자가 아니다
    expect(isSuperAdmin('boss@example.com', 'boss')).toBe(false);
    expect(isSuperAdmin('other@admin.invalid', 'boss')).toBe(false);
    // 아이디가 비었거나 형식이 틀리면 아무도 관리자가 아니다 (undefined 는 기본값=환경변수를 읽으므로 빈 문자열로)
    expect(isSuperAdmin('@admin.invalid', '')).toBe(false);
    expect(isSuperAdmin('a b@admin.invalid', 'a b')).toBe(false);
  });

  it('로그인 칸: @ 가 없으면 관리자 아이디, 있으면 그대로 이메일', () => {
    expect(loginEmailFrom(' nemo0824 ')).toBe('nemo0824@admin.invalid');
    expect(loginEmailFrom('member@example.com')).toBe('member@example.com');
  });

  it('앱 사용: 승인된 회원과 슈퍼어드민만', () => {
    expect(canUseApp('active', false)).toBe(true);
    expect(canUseApp('pending', false)).toBe(false);
    expect(canUseApp('suspended', false)).toBe(false);
    expect(canUseApp('pending', true)).toBe(true);
  });
});

describe('가입', () => {
  it('일반 가입은 승인 대기로 시작한다', async () => {
    expect((await signUp('member@example.com')).status).toBe('pending');
  });

  it('가입 요청에 status 를 넣어도 스스로 승인할 수 없다', async () => {
    const created = await signUp('sneaky@example.com', {status: 'active'});
    expect(created.status).toBe('pending');
  });

  it('관리자 예약 도메인(@admin.invalid)으로는 웹 가입이 안 된다 → 관리자 계정 가로채기 불가', async () => {
    await expect(signUp('boss@admin.invalid')).rejects.toThrow();
    expect(await db.select().from(user).where(eq(user.email, 'boss@admin.invalid'))).toHaveLength(
      0
    );
  });
});

describe('슈퍼어드민 계정 만들기 (서버 시작 시)', () => {
  it('없으면 만들고, 그 아이디·비밀번호로 로그인된다', async () => {
    expect(await ensureSuperAdmin(db, 'Boss', 'admin-pass-123')).toBe('created');
    const [row] = await db.select().from(user).where(eq(user.email, 'boss@admin.invalid'));
    expect(row!.status).toBe('active');

    const signedIn = await createAuth(db).api.signInEmail({
      body: {email: loginEmailFrom('boss'), password: 'admin-pass-123'},
    });
    expect(signedIn.user.email).toBe('boss@admin.invalid');
  });

  it('이미 있으면 비밀번호를 바꾸지 않는다', async () => {
    await ensureSuperAdmin(db, 'boss', 'admin-pass-123');
    expect(await ensureSuperAdmin(db, 'boss', 'another-pass-456')).toBe('exists');
    await expect(
      createAuth(db).api.signInEmail({
        body: {email: 'boss@admin.invalid', password: 'another-pass-456'},
      })
    ).rejects.toThrow();
  });

  it('아이디 형식이 틀리거나 비밀번호가 8자 미만이면 만들지 않는다', async () => {
    expect(await ensureSuperAdmin(db, 'a b', 'admin-pass-123')).toBe('skipped');
    expect(await ensureSuperAdmin(db, 'boss', 'short')).toBe('skipped');
    expect(await ensureSuperAdmin(db, undefined, 'admin-pass-123')).toBe('skipped');
    expect(await db.select().from(user)).toHaveLength(0);
  });
});

describe('승인·정지', () => {
  it('승인 대기 → 승인하면 active', async () => {
    await seedUser(db, 'm1', 'pending');
    expect(await setMemberStatus(db, 'm1', 'active')).toBe(true);
    const [row] = await db.select().from(user).where(eq(user.id, 'm1'));
    expect(row!.status).toBe('active');
  });

  it('없는 회원은 false', async () => {
    expect(await setMemberStatus(db, 'nobody', 'active')).toBe(false);
  });

  it('정지하면 로그인 세션이 모두 지워진다', async () => {
    await seedUser(db, 'm1');
    await db.insert(session).values({
      id: 's1',
      userId: 'm1',
      token: 't1',
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    await setMemberStatus(db, 'm1', 'suspended');
    expect(await db.select().from(session).where(eq(session.userId, 'm1'))).toHaveLength(0);
  });

  it('정지된 회원의 짧은 링크는 404, 다시 승인하면 302', async () => {
    const site = await seedUser(db, 'm1');
    const open = await makeLinkOpener(site.id);
    expect((await open()).status).toBe(302);

    await setMemberStatus(db, 'm1', 'suspended');
    expect((await open()).status).toBe(404);

    await setMemberStatus(db, 'm1', 'active');
    expect((await open()).status).toBe(302);
  });
});

describe('회원 목록·키', () => {
  it('승인 대기를 맨 위에, 링크 수와 키를 함께', async () => {
    const active = await seedUser(db, 'a1');
    await makeLinkOpener(active.id);
    await seedUser(db, 'p1', 'pending');

    const members = await listMembers(db);
    expect(members.map((m) => m.id)).toEqual(['p1', 'a1']);
    expect(members.find((m) => m.id === 'a1')).toMatchObject({
      linkCount: 1,
      apiKey: active.apiKey,
    });
  });

  it('키 재발급: 새 키로 바뀌고 이전 키는 사라진다', async () => {
    const site = await seedUser(db, 'm1');
    const next = await rotateMemberKey(db, 'm1');
    expect(next).toMatch(/^tk_/);
    expect(next).not.toBe(site.apiKey);
    const [row] = await db.select().from(sites).where(eq(sites.ownerId, 'm1'));
    expect(row!.apiKey).toBe(next);
    expect(await rotateMemberKey(db, 'nobody')).toBeNull();
  });
});
