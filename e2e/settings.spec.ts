import {expect, test} from '@playwright/test';

import {ADMIN_PASSWORD, adminLogIn, approveMember, memberSignUp} from './helpers';

import type {Browser, Page} from '@playwright/test';

/** 새 회원을 가입시키고 관리자가 승인한 뒤, 그 회원(사이트 주인) 화면을 돌려준다 */
async function approvedMember(browser: Browser, email: string): Promise<Page> {
  const member = await (await browser.newContext()).newPage();
  const admin = await (await browser.newContext()).newPage();
  await memberSignUp(member, email);
  await adminLogIn(admin, ADMIN_PASSWORD);
  await expect(admin).toHaveURL(/\/campaigns$/);
  await approveMember(admin, email);
  await admin.context().close();
  return member;
}

test('설정: 사이트 정보 저장 → 채널 추가·삭제가 새 캠페인 화면에 반영 → 전환 이름 중복 막기', async ({
  browser,
}) => {
  const page = await approvedMember(browser, `owner-${Date.now()}@example.com`);

  // 사이트 주인에게는 「설정」 메뉴가 보인다
  await page.goto('/campaigns');
  await page.getByRole('link', {name: '설정'}).click();
  await expect(page).toHaveURL(/\/settings$/);

  // 사이트 정보: 저장한 값이 새로 열어도 남아 있다
  const siteForm = page.locator('form', {has: page.getByLabel('사이트 이름')});
  await page.getByLabel('사이트 이름').fill('E2E 가게');
  await page.getByLabel('도메인').fill('shop.example.com');
  await page.getByLabel('기본 목적지').fill('https://shop.example.com/sale');
  await siteForm.getByRole('button', {name: '저장'}).click();
  await expect(page.getByText('사이트 정보를 저장했습니다.')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('사이트 이름')).toHaveValue('E2E 가게');
  await expect(page.getByLabel('도메인')).toHaveValue('shop.example.com');

  // SDK 설치: 도메인은 있고 수집은 아직 없다 → 설치 안내
  await expect(page.getByText(/아직 받은 수집이 없습니다.*shop\.example\.com/)).toBeVisible();

  // 채널 추가 → 새 캠페인 화면의 채널 목록에 생기고, 목적지는 방금 저장한 기본값
  const presetForm = page.locator('form', {has: page.getByLabel('채널 이름')});
  await page.getByLabel('채널 이름').fill('틱톡');
  await page.getByLabel('utm_source').fill('tiktok');
  await page.getByLabel('utm_medium').fill('social');
  await presetForm.getByRole('button', {name: '추가'}).click();
  await expect(page.getByText('utm_source=tiktok · utm_medium=social')).toBeVisible();

  await page.goto('/campaigns/new');
  await expect(page.getByRole('checkbox', {name: /틱톡/})).toBeChecked();
  await expect(page.getByLabel('목적지 주소')).toHaveValue('https://shop.example.com/sale');

  // 채널 삭제 → 새 캠페인 화면에서 빠진다
  await page.goto('/settings');
  await page.getByRole('button', {name: '틱톡 채널 지우기'}).click();
  await page.getByRole('alertdialog').getByRole('button', {name: '지우기'}).click();
  await expect(page.getByText('utm_source=tiktok · utm_medium=social')).toHaveCount(0);
  await page.goto('/campaigns/new');
  await expect(page.getByRole('checkbox', {name: /틱톡/})).toHaveCount(0);

  // 전환 이름: 추가되고, 같은 이름은 다시 못 넣는다
  await page.goto('/settings');
  const conversionForm = page.locator('form', {has: page.getByLabel('이벤트 이름')});
  await page.getByLabel('이벤트 이름').fill('문의');
  await conversionForm.getByRole('button', {name: '추가'}).click();
  await expect(page.getByRole('list', {name: '전환 이벤트'}).getByText('문의')).toBeVisible();
  await page.getByLabel('이벤트 이름').fill('문의');
  await conversionForm.getByRole('button', {name: '추가'}).click();
  await expect(page.getByText('이미 있는 이름입니다.')).toBeVisible();

  await page.context().close();
});

test('설정: 정기 리포트는 Slack 주소가 아니면 저장을 거절하고, 주기 변경은 새로 열어도 남는다', async ({
  browser,
}) => {
  const page = await approvedMember(browser, `report-${Date.now()}@example.com`);
  await page.goto('/settings');

  // 아무 주소나 넣으면 서버가 거절한다 (서버가 남의 주소로 대신 요청하지 않게)
  await page.getByLabel('Slack 웹훅 주소').fill('https://example.com/not-slack');
  await page
    .locator('form', {has: page.getByLabel('Slack 웹훅 주소')})
    .getByRole('button', {name: '저장'})
    .click();
  await expect(
    page.getByText('https://hooks.slack.com/services/ 로 시작하는 웹훅 주소를 넣어 주세요.')
  ).toBeVisible();
  await expect(page.getByRole('button', {name: '지금 시험 발송'})).toHaveCount(0);

  // 주기: 매월 1일로 바꾸면 저장되고, 새로 열어도 그대로
  const frequency = page.getByRole('radiogroup', {name: '보내는 주기'});
  await frequency.getByRole('radio', {name: '매월 1일'}).click();
  await expect(page.getByText(/매월 1일 오전 9시에 지난달 한 달 숫자를 보냅니다/)).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('radiogroup', {name: '보내는 주기'}).getByRole('radio', {name: '매월 1일'})
  ).toBeChecked();

  await page.context().close();
});

test('권한: 일반 회원은 회원 관리 화면이 없는 것처럼 보이고, 개인 계정은 팀을 열 수 없다', async ({
  browser,
}) => {
  const page = await approvedMember(browser, `plain-${Date.now()}@example.com`);

  // 회원 관리 메뉴가 없고, 주소를 직접 쳐도 「없는 페이지」만 나온다.
  // (응답 코드는 보지 않는다 — 화면을 흘려보내기 시작한 뒤라 200 으로 나가고, 내용만 없는 페이지로 바뀐다)
  await page.goto('/campaigns');
  await expect(page.getByRole('link', {name: '회원 관리'})).toHaveCount(0);
  await page.goto('/admin');
  await expect(page.getByRole('heading', {name: '페이지를 찾을 수 없습니다'})).toBeVisible();
  await expect(page.getByRole('heading', {name: '회원 관리'})).toHaveCount(0);
  await expect(page.getByRole('button', {name: '승인'})).toHaveCount(0);
  await expect(page.getByText(/@example\.com/)).toHaveCount(0);

  // 회사 구글 계정이 아닌 주인은 팀 열기 버튼이 잠겨 있다
  await page.goto('/settings');
  await expect(
    page.getByText(/회사 구글 계정\(구글 워크스페이스\)으로 로그인한 주인만/)
  ).toBeVisible();
  await expect(page.getByRole('button', {name: '팀 열기'})).toBeDisabled();

  await page.context().close();
});
