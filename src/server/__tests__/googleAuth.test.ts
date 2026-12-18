import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {oauthErrorMessage} from '@/components/auth/authErrors';
import {createTestDb} from '@/test/db';

import {createAuth, googleCredentials, memberEmailAuthForTests} from '../auth';
import {ensureSuperAdmin} from '../members';

import type {Db} from '@/db';

let db: Db;
let close: () => Promise<void>;

beforeEach(async () => {
  ({db, close} = await createTestDb());
  vi.stubEnv('APP_URL', 'http://localhost:4200');
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await close();
});

describe('구글 로그인 켜기·끄기', () => {
  it('키가 둘 다 있어야 켜진다', () => {
    vi.stubEnv('GOOGLE_CLIENT_ID', '');
    vi.stubEnv('GOOGLE_CLIENT_SECRET', '');
    expect(googleCredentials()).toBeNull();
    vi.stubEnv('GOOGLE_CLIENT_ID', 'id-only');
    expect(googleCredentials()).toBeNull();
    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'secret');
    expect(googleCredentials()).toEqual({clientId: 'id-only', clientSecret: 'secret'});
  });

  it('켜져 있으면 구글 로그인 화면 주소를 돌려준다 (돌아올 주소 = /api/auth/callback/google)', async () => {
    vi.stubEnv('GOOGLE_CLIENT_ID', 'test-client-id');
    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'test-secret');
    const result = await createAuth(db).api.signInSocial({
      body: {provider: 'google', callbackURL: '/campaigns'},
    });
    const url = new URL(result.url ?? '');
    expect(url.host).toBe('accounts.google.com');
    expect(url.searchParams.get('client_id')).toBe('test-client-id');
    expect(url.searchParams.get('redirect_uri')).toBe(
      'http://localhost:4200/api/auth/callback/google'
    );
    expect(url.searchParams.get('prompt')).toBe('select_account');
  });

  it('꺼져 있으면 구글 로그인 요청이 거부된다', async () => {
    vi.stubEnv('GOOGLE_CLIENT_ID', '');
    vi.stubEnv('GOOGLE_CLIENT_SECRET', '');
    await expect(
      createAuth(db).api.signInSocial({body: {provider: 'google', callbackURL: '/campaigns'}})
    ).rejects.toThrow();
  });

  it('이메일로 먼저 가입된 주소에 구글 계정을 자동으로 붙이지 않는다 (계정 가로채기 방지)', () => {
    expect(createAuth(db).options.account?.accountLinking?.disableImplicitLinking).toBe(true);
  });
});

describe('회원은 구글로만', () => {
  beforeEach(() => {
    vi.stubEnv('SUPER_ADMIN_ID', 'boss');
    vi.stubEnv('TEST_EMAIL_AUTH', '');
  });

  it('이메일 가입 요청은 거부된다', async () => {
    await expect(
      createAuth(db).api.signUpEmail({
        body: {name: '회원', email: 'member@example.com', password: 'password123'},
      })
    ).rejects.toThrow();
  });

  it('이메일 계정이 이미 있어도 회원은 이메일로 로그인할 수 없다 (GOOGLE_ONLY)', async () => {
    // 테스트 스위치를 잠깐 켜서 예전 방식 회원을 만든 뒤 끈다
    vi.stubEnv('TEST_EMAIL_AUTH', '1');
    await createAuth(db).api.signUpEmail({
      body: {name: '회원', email: 'member@example.com', password: 'password123'},
    });
    vi.stubEnv('TEST_EMAIL_AUTH', '');
    await expect(
      createAuth(db).api.signInEmail({
        body: {email: 'member@example.com', password: 'password123'},
      })
    ).rejects.toMatchObject({body: {code: 'GOOGLE_ONLY'}});
  });

  it('슈퍼어드민은 아이디·비밀번호로 로그인된다', async () => {
    await ensureSuperAdmin(db, 'boss', 'admin-pass-123');
    const signedIn = await createAuth(db).api.signInEmail({
      body: {email: 'boss@admin.invalid', password: 'admin-pass-123'},
    });
    expect(signedIn.user.email).toBe('boss@admin.invalid');
  });

  it('운영 빌드에서는 테스트 스위치를 켜도 무시한다', () => {
    vi.stubEnv('TEST_EMAIL_AUTH', '1');
    expect(memberEmailAuthForTests()).toBe(true);
    vi.stubEnv('NODE_ENV', 'production');
    expect(memberEmailAuthForTests()).toBe(false);
  });
});

describe('구글 로그인 실패 문구', () => {
  it('예전 이메일 계정과 겹치면 관리자 문의로 안내한다', () => {
    expect(oauthErrorMessage('unable_to_link_account')).toContain('관리자에게 문의');
    expect(oauthErrorMessage('something_else')).toContain('구글 로그인에 실패');
    expect(oauthErrorMessage(undefined)).toBeUndefined();
  });
});
