import {afterEach, describe, expect, it, vi} from 'vitest';

import {POST} from '../route';

// DB·발송은 가짜로: 이 테스트는 "누가 부를 수 있나"만 본다
const {runWeeklyReports} = vi.hoisted(() => ({
  runWeeklyReports: vi.fn(async () => ({sent: 0, failed: 0, skipped: 0})),
}));
vi.mock('@/db', () => ({getDb: () => ({})}));
vi.mock('@/server/urls', () => ({getPublicBaseUrl: async () => 'https://t.example'}));
vi.mock('@/server/report/weekly', () => ({runWeeklyReports}));

const SECRET = 'cron-secret-for-test-0123456789';

function call(authorization?: string) {
  return POST(
    new Request('http://localhost/api/cron/weekly-report', {
      method: 'POST',
      headers: authorization ? {authorization} : {},
    })
  );
}

describe('주간 리포트 예약 실행 라우트', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    runWeeklyReports.mockClear();
  });

  it('CRON_SECRET 이 없으면 503 (꺼져 있음)', async () => {
    vi.stubEnv('CRON_SECRET', '');
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(503);
    expect(runWeeklyReports).not.toHaveBeenCalled();
  });

  it('헤더가 없거나, 길이가 다르거나, 값이 틀리면 401 (500 아님)', async () => {
    vi.stubEnv('CRON_SECRET', SECRET);
    expect((await call()).status).toBe(401);
    expect((await call('Bearer x')).status).toBe(401);
    expect((await call(`Bearer ${SECRET.replace('0', '9')}`)).status).toBe(401);
    expect(runWeeklyReports).not.toHaveBeenCalled();
  });

  it('맞는 키면 실행하고 요약을 돌려준다', async () => {
    vi.stubEnv('CRON_SECRET', SECRET);
    const response = await call(`Bearer ${SECRET}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({sent: 0, failed: 0, skipped: 0});
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(runWeeklyReports).toHaveBeenCalledTimes(1);
  });
});
