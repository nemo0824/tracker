import {expect, test} from '@playwright/test';

import {ADMIN_PASSWORD, adminLogIn} from './helpers';

// 폰 폭(아이폰 14 기준 390). 표는 자기 상자 안에서 옆으로 밀리는 게 정상이라, 화면 전체가 밀리는지만 본다
test.use({viewport: {width: 390, height: 844}});

test('폰 폭: 주요 화면이 옆으로 밀리지 않고, 캠페인 상세의 버튼이 화면 안에서 접힌다', async ({
  page,
}) => {
  await adminLogIn(page, ADMIN_PASSWORD);
  await expect(page).toHaveURL(/\/campaigns$/);

  // 버튼 4개와 긴 이름이 한 번에 나오는 화면을 만든다 (가장 넘치기 쉬운 곳)
  await page.goto('/campaigns/new');
  await page
    .getByLabel('캠페인 이름')
    .fill(`폰 화면 확인 ${Date.now()} 신규 가입 감사 할인 이벤트`);
  await page.getByLabel('목적지 주소').fill('https://example.com/event/year-end-sale?ref=tracker');
  await page.getByRole('button', {name: /링크 \d+개 만들기/}).click();
  await expect(page).toHaveURL(/\/campaigns\/[0-9a-f-]{36}$/);
  const detailPath = new URL(page.url()).pathname;

  for (const path of ['/campaigns', detailPath, '/campaigns/new', '/analytics', '/settings']) {
    await page.goto(path);
    await expect(page.getByRole('heading', {level: 1}).first()).toBeVisible();
    const {scrollWidth, clientWidth} = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth, `${path} 화면이 옆으로 밀린다`).toBeLessThanOrEqual(clientWidth);
  }

  // 상세의 수정 버튼들은 전부 화면 안에 있다 (오른쪽 끝이 화면 폭을 넘지 않는다)
  await page.goto(detailPath);
  for (const name of ['이름 바꾸기', '채널 추가', '보관']) {
    const box = await page.getByRole('button', {name, exact: true}).boundingBox();
    expect(box, `${name} 버튼`).not.toBeNull();
    expect((box?.x ?? 0) + (box?.width ?? 0), `${name} 버튼 오른쪽 끝`).toBeLessThanOrEqual(390);
  }
  const csv = await page.getByRole('link', {name: 'CSV 받기'}).boundingBox();
  expect((csv?.x ?? 0) + (csv?.width ?? 0), 'CSV 받기 오른쪽 끝').toBeLessThanOrEqual(390);
});
