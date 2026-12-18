/**
 * 로그인 (better-auth). 세션은 httpOnly 쿠키.
 * - 회원: 구글로만 가입·로그인 (비밀번호를 우리가 저장하지 않는다, 이메일 확인은 구글이 한다)
 * - 슈퍼어드민: 아이디·비밀번호 (구글 장애 때도 관리 가능하게). 이메일 로그인 경로는 관리자 계정만 통과
 * 비밀번호 해시·세션 만료·로그인 시도 제한은 라이브러리가 처리한다 (직접 짜지 않는다)
 */
import {betterAuth} from 'better-auth';
import {drizzleAdapter} from 'better-auth/adapters/drizzle';
import {APIError, createAuthMiddleware} from 'better-auth/api';
import {nextCookies} from 'better-auth/next-js';

import {getDb} from '@/db';
import {account, session, user, verification} from '@/db/schema';
import {isReservedAdminEmail} from '@/lib/adminAccount';

import {isSuperAdmin} from './members';
import {ensureSite} from './sites';

import type {Db} from '@/db';

export const MIN_PASSWORD_LENGTH = 8;

/** 구글 로그인 키가 둘 다 있을 때만 켠다. 없으면 화면에 구글 버튼도 안 보인다 */
export function googleCredentials(): {clientId: string; clientSecret: string} | null {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  return clientId && clientSecret ? {clientId, clientSecret} : null;
}

/**
 * 테스트(vitest·E2E)에서만 회원 이메일 가입·로그인을 연다. 구글 화면은 자동 테스트로 통과할 수 없어서다.
 * 운영 빌드(NODE_ENV=production)에서는 환경변수를 켜도 무시한다
 */
export function memberEmailAuthForTests(): boolean {
  return process.env.NODE_ENV !== 'production' && process.env.TEST_EMAIL_AUTH === '1';
}

export function createAuth(db: Db) {
  const google = googleCredentials();
  const emailForTests = memberEmailAuthForTests();
  return betterAuth({
    baseURL: process.env.APP_URL,
    database: drizzleAdapter(db, {provider: 'pg', schema: {user, session, account, verification}}),
    // 구글로 가입한 회원도 상태는 승인 대기 (아래 user.additionalFields 기본값)
    socialProviders: google ? {google: {...google, prompt: 'select_account'}} : {},
    account: {
      accountLinking: {
        // 이메일로 먼저 가입된 주소에 구글 로그인을 자동으로 붙이지 않는다.
        // 이메일 인증이 없어서, 남이 내 주소로 먼저 가입해 두면 내 구글 로그인이 그 사람 계정에 붙을 수 있다
        disableImplicitLinking: true,
      },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: 128,
      autoSignIn: true,
      // 회원 가입은 구글로만. 관리자 계정은 서버 시작 때 따로 만든다 (members.ensureSuperAdmin)
      disableSignUp: !emailForTests,
    },
    hooks: {
      // 이메일·비밀번호 로그인은 슈퍼어드민 계정만 (예전에 이메일로 만든 회원 계정도 막힌다)
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== '/sign-in/email' || emailForTests) return;
        const email: unknown = ctx.body?.email;
        if (typeof email !== 'string' || !isSuperAdmin(email)) {
          throw new APIError('FORBIDDEN', {
            code: 'GOOGLE_ONLY',
            message: '회원은 Google로 로그인합니다.',
          });
        }
      }),
    },
    user: {
      additionalFields: {
        // input:false — 가입 요청 본문에 status 를 넣어도 무시한다 (스스로 승인 방지)
        status: {type: 'string', required: false, defaultValue: 'pending', input: false},
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
    },
    // 개발 환경에서도 켠다 (기본값은 운영에서만). 서버 1대라 메모리 저장
    rateLimit: {
      enabled: true,
      storage: 'memory',
      window: 60,
      max: 100,
      customRules: {
        '/sign-in/email': {window: 60, max: 10},
        '/sign-up/email': {window: 60, max: 5},
      },
    },
    databaseHooks: {
      user: {
        create: {
          // 관리자용 예약 도메인(@admin.invalid)으로는 웹 가입 불가 → 관리자 계정을 남이 먼저 만들 수 없다
          before: async (data) => {
            if (isReservedAdminEmail(data.email)) return false;
            return {data};
          },
          // 가입하면 사이트 1개와 기본 채널을 만들어 둔다 (상태는 승인 대기)
          after: async (created) => {
            await ensureSite(db, created.id);
          },
        },
      },
    },
    plugins: [nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

const globalForAuth = globalThis as unknown as {trackerAuth?: Auth};

export function getAuth(): Auth {
  globalForAuth.trackerAuth ??= createAuth(getDb());
  return globalForAuth.trackerAuth;
}
