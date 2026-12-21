import {expect, test} from '@playwright/test';

import {ADMIN_PASSWORD, BASE_URL, adminLogIn, approveMember, memberSignUp} from './helpers';

/** 헤드리스 크롬 UA 는 봇으로 걸러지므로, 사람 방문은 일반 크롬 UA 로 흉내 낸다 */
const CHROME =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const SHOP = 'http://shop.test';

/**
 * 크롬은 "공개 사이트(shop.test) → localhost" 요청을 사설망 접근으로 막는다.
 * 운영에선 tracker 가 공개 주소라 해당 없고, 테스트 서버만 localhost 라서 이 파일에서만 그 검사를 끈다
 */
test.use({
  launchOptions: {
    args: [
      // 크롬 실행 플래그라 CSS 변수가 아니다 (규칙이 문자열 시작의 `--x` 를 변수 참조로 본다)
      // eslint-disable-next-line @nemo/css-vars-defined
      '--disable-features=BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights,LocalNetworkAccessChecks',
    ],
  },
});

/** 회원 사이트 흉내: 설치 코드 한 줄 + 문의 버튼. 실제 SDK(/sdk.js)를 이 서버에서 받아 실행한다 */
function shopHtml(apiKey: string) {
  return `<!doctype html><html><head><title>상점</title>
<script src="${BASE_URL}/sdk.js" data-api-key="${apiKey}" data-endpoint="${BASE_URL}/api/collect" defer></script>
</head><body><h1>상점</h1>
<button type="button" onclick="TrackerSdk.tracker.track('문의')">문의하기</button>
</body></html>`;
}

test('실제 SDK: 클릭 → 방문 → 전환 1·1·1, 방문 분석·그래프 메모·CSV·공유 링크', async ({
  browser,
}) => {
  const memberEmail = `sdk-${Date.now()}@example.com`;
  const admin = await (await browser.newContext()).newPage();
  const memberContext = await browser.newContext({userAgent: CHROME});
  const member = await memberContext.newPage();

  await memberSignUp(member, memberEmail);
  await adminLogIn(admin, ADMIN_PASSWORD);
  await expect(admin).toHaveURL(/\/campaigns$/);
  await approveMember(admin, memberEmail);

  // 설정: 도메인 저장 → 설치 안내, 전환 이벤트 '문의' 등록
  await member.goto('/settings');
  await expect(member.getByText('도메인’을 저장하세요.', {exact: false})).toBeVisible();
  // 리포트 연결 전이면 Slack 만드는 법이 펼쳐져 있고 앱 설정을 복사할 수 있다
  await expect(member.getByText('Slack 웹훅 주소 만드는 법')).toBeVisible();
  await expect(member.getByRole('button', {name: 'Slack 앱 설정 복사'})).toBeVisible();
  await member.getByLabel('도메인').fill('shop.test');
  await member.getByLabel('도메인').press('Enter'); // 사이트 정보 폼 저장 (리포트에도 '저장' 버튼이 있다)
  await expect(member.getByText('아직 받은 수집이 없습니다.', {exact: false})).toBeVisible();
  await member.getByLabel('이벤트 이름').fill('문의');
  await member.getByLabel('이벤트 이름').press('Enter');
  await expect(member.getByRole('list', {name: '전환 이벤트'}).getByText('문의')).toBeVisible();
  const apiKey = (await member.getByText(/^tk_/).first().textContent())?.trim() ?? '';
  expect(apiKey).toMatch(/^tk_/);
  const snippet = await member.getByText(/<script src=/).textContent();
  expect(snippet).toContain(`${BASE_URL}/sdk.js`);
  expect(snippet).toContain(`data-endpoint="${BASE_URL}/api/collect"`);

  // 캠페인: 목적지는 회원 사이트
  await member.goto('/campaigns/new');
  await member.getByLabel('캠페인 이름').fill('SDK 연결');
  await member.getByLabel('목적지 주소').fill(`${SHOP}/landing`);
  for (const channel of ['네이버 블로그', '카카오톡', 'QR 코드']) {
    await member.getByRole('checkbox', {name: new RegExp(channel)}).click();
  }
  await member.getByRole('button', {name: '링크 2개 만들기'}).click();
  await expect(member).toHaveURL(/\/campaigns\/[0-9a-f-]{36}$/);
  const detailUrl = member.url();
  const shortText = await member
    .getByText(/localhost:\d+\/r\/[0-9A-Za-z]{7}/)
    .first()
    .textContent();
  const code = shortText?.match(/\/r\/([0-9A-Za-z]{7})/)?.[1];
  expect(code).toBeTruthy();

  // 방문자: 짧은 링크 → 302 → 회원 사이트(가짜 응답) → SDK 가 page_view 전송 → 문의 클릭.
  // Playwright 는 서버 리다이렉트로 이어진 요청은 가로채지 못해서, 클릭(302)은 요청으로 받고 Location 을 브라우저로 연다
  const click = await member.request.get(`/r/${code}`, {
    headers: {'user-agent': CHROME},
    maxRedirects: 0,
  });
  expect(click.status()).toBe(302);
  const landing = click.headers().location ?? '';
  expect(landing).toMatch(/^http:\/\/shop\.test\/landing\?.*tk_cid=/);

  await memberContext.route(/^http:\/\/shop\.test\//, (route) =>
    route.fulfill({status: 200, contentType: 'text/html; charset=utf-8', body: shopHtml(apiKey)})
  );
  const visitor = await memberContext.newPage();
  const firstCollect = visitor.waitForResponse(
    (r) => r.url() === `${BASE_URL}/api/collect` && r.request().method() === 'POST'
  );
  await visitor.goto(landing);
  expect((await firstCollect).status()).toBe(204);

  const conversionCollect = visitor.waitForResponse(
    (r) =>
      r.url() === `${BASE_URL}/api/collect` &&
      (r.request().postData() ?? '').includes('"name":"문의"')
  );
  await visitor.getByRole('button', {name: '문의하기'}).click();
  expect((await conversionCollect).status()).toBe(204);

  // 결과: 설치 확인, 목록·상세의 깔때기
  await member.goto('/settings');
  await expect(member.getByText(/설치됨 · 마지막 수신/)).toBeVisible();
  await member.goto('/campaigns');
  const row = member.getByRole('row', {name: /SDK 연결/});
  await expect(row.getByRole('img', {name: '클릭 1, 방문 1, 전환 1'})).toBeVisible();
  await member.goto(detailUrl);
  await expect(member.getByRole('img', {name: '클릭 1, 방문 1, 전환 1'})).toBeVisible();

  // 방문 분석: 방금 들어온 방문 1건이 표에
  await member.getByRole('link', {name: '방문 분석'}).click();
  await expect(member).toHaveURL(/\/analytics$/);
  await expect(member.getByRole('heading', {name: '방문 분석'})).toBeVisible();
  // 캠페인 표: utm_campaign=sdk_연결 로 방문자 1·방문 1·전환 1
  await expect(
    member.getByRole('table', {name: '캠페인'}).getByRole('row', {name: 'sdk_연결 1 1 1'})
  ).toBeVisible();
  // 전환 경로: 첫 방문에서 바로 전환 → 처음·마지막 유입이 같은 1건
  await expect(member.getByText(/전환 1건 중\s*0건/)).toBeVisible();
  // 이벤트 표: 문의 1번·1명, 전환 표시
  await expect(
    member.getByRole('table', {name: '이벤트'}).getByRole('row', {name: /문의\s*전환\s*1\s*1/})
  ).toBeVisible();
  await member.getByRole('radio', {name: '30일'}).click();
  await expect(member).toHaveURL(/\/analytics\?days=30$/);

  // 그래프 메모: 상세에서 오늘 날짜로 한 줄
  await member.goto(detailUrl);
  await member.getByLabel('그래프 메모').fill('릴스 게시');
  await member.getByRole('button', {name: '추가', exact: true}).click();
  await expect(member.getByRole('button', {name: /릴스 게시 메모 지우기/})).toBeVisible();

  // CSV: 캠페인 링크 표
  const download = member.waitForEvent('download');
  await member.getByRole('link', {name: 'CSV 받기'}).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('SDK 연결_링크.csv');
  const csv = await (await file.createReadStream()).toArray();
  const text = Buffer.concat(csv).toString('utf8');
  expect(text.startsWith('\uFEFF채널,짧은 주소')).toBe(true);

  // 공유: 로그인 안 한 사람도 숫자를 보고, 끊으면 404
  await member.getByRole('button', {name: '공유 주소 만들기'}).click();
  const shareUrl =
    (await member.getByLabel('공유 주소', {exact: true}).textContent())?.trim() ?? '';
  expect(shareUrl).toMatch(/\/share\/[A-Za-z0-9_-]{32}$/);
  const stranger = await (await browser.newContext()).newPage();
  const shared = await stranger.goto(shareUrl);
  expect(shared?.headers()['referrer-policy']).toBe('no-referrer');
  await expect(stranger.getByRole('heading', {name: 'SDK 연결'})).toBeVisible();
  await expect(stranger.getByRole('img', {name: '클릭 1, 방문 1, 전환 1'})).toBeVisible();
  await expect(stranger.getByRole('listitem').filter({hasText: '릴스 게시'})).toBeVisible(); // 차트 점선 글자와 메모 목록 두 곳에 나온다
  await expect(stranger.getByText(/\/r\/[0-9A-Za-z]{7}/)).toHaveCount(0);
  // 수정 기능이 하나도 없다 (개발 서버가 붙이는 devtools 버튼만 빼고 센다)
  const shareButtons = await stranger
    .getByRole('button')
    .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? e.textContent ?? ''));
  expect(shareButtons.filter((name) => !/dev ?tools/i.test(name))).toEqual([]);

  await member.getByRole('button', {name: '공유 끊기'}).click();
  await member.getByRole('alertdialog').getByRole('button', {name: '끊기'}).click();
  await expect(member.getByRole('button', {name: '공유 주소 만들기'})).toBeVisible();
  const gone = await stranger.goto(shareUrl);
  expect(gone?.status()).toBe(404);
});
