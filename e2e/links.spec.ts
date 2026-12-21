import {expect, test} from '@playwright/test';

import {ADMIN_PASSWORD, adminLogIn, memberSignUp} from './helpers';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const KAKAO_SCRAP = 'Mozilla/5.0 (compatible; kakaotalk-scrap/1.0; +https://devtalk.kakao.com/)';

test('회원 가입 → 승인 대기 → 관리자 승인 → 링크 만들기·클릭 1 → 관리자 정지', async ({
  browser,
  request,
}) => {
  const memberEmail = `member-${Date.now()}@example.com`;
  const member = await (await browser.newContext()).newPage();
  const admin = await (await browser.newContext()).newPage();

  // 회원: 가입하면 승인 대기 화면
  await memberSignUp(member, memberEmail);
  await member.goto('/campaigns');
  await expect(member).toHaveURL(/\/pending$/);
  await expect(
    member.getByRole('heading', {name: '관리자 승인을 기다리고 있습니다'})
  ).toBeVisible();
  // 승인 전엔 앱 화면에 못 들어간다
  await member.goto('/campaigns');
  await expect(member).toHaveURL(/\/pending$/);
  await member.goto('/admin');
  await expect(member).toHaveURL(/\/pending$/);

  // 관리자: 서버가 시작할 때 만든 계정에 아이디로 로그인 → 회원 관리에서 승인
  await adminLogIn(admin, 'wrong-password');
  await expect(admin.getByText('아이디 또는 비밀번호가 맞지 않습니다.')).toBeVisible();
  await adminLogIn(admin, ADMIN_PASSWORD);
  await expect(admin).toHaveURL(/\/campaigns$/);
  await admin.getByRole('link', {name: '회원 관리'}).click();
  const memberRow = admin.getByRole('row', {name: new RegExp(memberEmail)});
  await expect(memberRow.getByText('승인 대기')).toBeVisible();
  await expect(memberRow.getByText('승인 후 발급')).toBeVisible();
  await memberRow.getByRole('button', {name: '승인'}).click();
  await expect(memberRow.getByText('사용 중')).toBeVisible();
  await expect(memberRow.getByText(/^tk_/)).toBeVisible();

  // 회원: 승인 뒤 캠페인 만들기 (기본 5개 중 3개 끄기)
  await member.goto('/campaigns');
  await expect(member).toHaveURL(/\/campaigns$/);
  await member.getByRole('link', {name: '새 캠페인'}).click();
  await member.getByLabel('캠페인 이름').fill('1편 출석 체크');
  await member.getByLabel('목적지 주소').fill('https://example.com/landing');
  for (const channel of ['네이버 블로그', '카카오톡', 'QR 코드']) {
    await member.getByRole('checkbox', {name: new RegExp(channel)}).click();
  }
  await member.getByRole('button', {name: '링크 2개 만들기'}).click();
  await expect(member).toHaveURL(/\/campaigns\/[0-9a-f-]{36}$/);
  const shortText = await member
    .getByText(/localhost:\d+\/r\/[0-9A-Za-z]{7}/)
    .first()
    .textContent();
  const code = shortText?.match(/\/r\/([0-9A-Za-z]{7})/)?.[1];
  expect(code).toBeTruthy();

  // 사람 1번 + 카톡 미리보기 1번 → 목록에 클릭 1
  const human = await request.get(`/r/${code}`, {headers: {'user-agent': IPHONE}, maxRedirects: 0});
  expect(human.status()).toBe(302);
  expect(human.headers().location).toContain('utm_campaign=');
  expect(human.headers().location).toContain('tk_cid=');
  const bot = await request.get(`/r/${code}`, {
    headers: {'user-agent': KAKAO_SCRAP},
    maxRedirects: 0,
  });
  expect(bot.status()).toBe(302);
  await member.goto('/campaigns');
  const row = member.getByRole('row', {name: /1편 출석 체크/});
  await expect(row.getByRole('img', {name: /클릭 1, 방문 SDK 설치 전/})).toBeVisible();

  // 관리자: 정지 → 회원은 로그아웃되고 링크는 404
  await admin.reload();
  await memberRow.getByRole('button', {name: '정지'}).click();
  await admin.getByRole('alertdialog').getByRole('button', {name: '정지'}).click();
  await expect(memberRow.getByText('정지', {exact: true})).toBeVisible();
  await member.goto('/campaigns');
  await expect(member).toHaveURL(/\/login$/);
  const stopped = await request.get(`/r/${code}`, {
    headers: {'user-agent': IPHONE},
    maxRedirects: 0,
  });
  expect(stopped.status()).toBe(404);
});

test('로그인 화면: 가입 화면은 없고, 구글 키가 없으면 안내가 나온다', async ({page}) => {
  await page.goto('/signup');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText('구글 로그인이 아직 설정되지 않았습니다.')).toBeVisible();
  await expect(page.getByLabel('관리자 아이디')).toHaveCount(0);
});

test('로그인하지 않으면 캠페인·회원 관리 화면 대신 로그인으로 간다', async ({page}) => {
  await page.goto('/campaigns');
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/login$/);
});

test('캠페인 수정: 이름 바꾸기 → 채널 추가 → 보관하면 목록에서 빠지고 보관함에 보인다', async ({
  page,
  request,
}) => {
  const name = `수정 테스트 ${Date.now()}`;
  await adminLogIn(page, ADMIN_PASSWORD);
  await expect(page).toHaveURL(/\/campaigns$/);

  // 채널 2개(인스타그램·유튜브)로 만들기
  await page.getByRole('link', {name: '새 캠페인'}).click();
  await page.getByLabel('캠페인 이름').fill(name);
  await page.getByLabel('목적지 주소').fill('https://example.com/landing');
  for (const channel of ['네이버 블로그', '카카오톡', 'QR 코드']) {
    await page.getByRole('checkbox', {name: new RegExp(channel)}).click();
  }
  await page.getByRole('button', {name: '링크 2개 만들기'}).click();
  await expect(page).toHaveURL(/\/campaigns\/[0-9a-f-]{36}$/);
  const firstShort = await page
    .getByText(/localhost:\d+\/r\/[0-9A-Za-z]{7}/)
    .first()
    .textContent();
  const code = firstShort?.match(/\/r\/([0-9A-Za-z]{7})/)?.[1];

  // 이름 바꾸기: 제목만 바뀌고 utm_campaign 은 그대로
  const slugText = await page.getByText(/utm_campaign=/).textContent();
  await page.getByRole('button', {name: '이름 바꾸기'}).click();
  const renameDialog = page.getByRole('dialog');
  await renameDialog.getByLabel('캠페인 이름').fill(`${name} 새이름`);
  await renameDialog.getByRole('button', {name: '저장'}).click();
  await expect(page.getByRole('heading', {name: `${name} 새이름`})).toBeVisible();
  await expect(page.getByText(/utm_campaign=/)).toHaveText(slugText ?? '');

  // 채널 추가: 이미 있는 채널은 고를 수 없고, 네이버 블로그만 추가
  await page.getByRole('button', {name: '채널 추가'}).click();
  const addDialog = page.getByRole('dialog');
  await expect(addDialog.getByRole('checkbox', {name: /인스타그램/})).toBeDisabled();
  await addDialog.getByRole('checkbox', {name: /네이버 블로그/}).click();
  await addDialog.getByRole('button', {name: '링크 1개 추가'}).click();
  await expect(page.getByText(/링크 3개/)).toBeVisible();

  // 보관: 목록에서 빠지고, 보관함에서 「보관됨」으로 보이고, 링크는 계속 이동
  await page.getByRole('button', {name: '보관', exact: true}).click();
  await page.getByRole('alertdialog').getByRole('button', {name: '보관'}).click();
  await expect(page.getByText(/^보관됨 · /)).toBeVisible();
  await page.goto('/campaigns');
  await expect(page.getByRole('row', {name: new RegExp(`${name} 새이름`)})).toHaveCount(0);
  await page.getByRole('link', {name: '보관함 보기'}).click();
  await expect(page).toHaveURL(/archived=1/);
  await expect(page.getByRole('row', {name: new RegExp(`${name} 새이름.*보관됨`)})).toBeVisible();
  const res = await request.get(`/r/${code}`, {headers: {'user-agent': IPHONE}, maxRedirects: 0});
  expect(res.status()).toBe(302);
});
