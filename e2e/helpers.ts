import {expect} from '@playwright/test';

import type {Page} from '@playwright/test';

// playwright.config.ts 의 SUPER_ADMIN_ID·PASSWORD·PORT (테스트 전용 값)
export const ADMIN_ID = 'e2eadmin';
export const ADMIN_PASSWORD = 'e2e-admin-pass';
export const BASE_URL = `http://localhost:${process.env.E2E_PORT ?? 4310}`;

/** 관리자 로그인: 접힌 "관리자 로그인"을 펼쳐 아이디로 */
export async function adminLogIn(page: Page, password: string) {
  await page.goto('/login');
  await page.getByRole('button', {name: '관리자 로그인'}).click();
  await page.getByLabel('관리자 아이디').fill(ADMIN_ID);
  await page.getByLabel('비밀번호', {exact: true}).fill(password);
  await page.getByRole('button', {name: '관리자 로그인'}).click();
}

/**
 * 회원 가입: 실제로는 구글로만 한다. 구글 화면은 자동 테스트로 통과할 수 없어서,
 * 테스트 서버(TEST_EMAIL_AUTH=1, 운영에선 무시됨)에서만 열리는 이메일 가입 API 로 대신한다.
 * 가입 이후(승인 대기 → 승인 → 사용)는 구글 회원과 똑같다
 */
export async function memberSignUp(page: Page, email: string) {
  const response = await page.request.post('/api/auth/sign-up/email', {
    data: {name: '회원', email, password: 'password123'},
    headers: {origin: BASE_URL},
  });
  expect(response.ok()).toBe(true);
}

/** 관리자 화면에서 회원 한 명 승인 (관리자 로그인된 페이지) */
export async function approveMember(admin: Page, email: string) {
  await admin.goto('/admin');
  const row = admin.getByRole('row', {name: new RegExp(email)});
  await row.getByRole('button', {name: '승인'}).click();
  await expect(row.getByText('사용 중')).toBeVisible();
  return row;
}
