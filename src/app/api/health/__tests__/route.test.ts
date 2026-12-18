import {afterEach, describe, expect, it, vi} from 'vitest';

import {GET} from '../route';

// DB 는 가짜로: 답하는 경우·실패하는 경우만 본다
const {execute} = vi.hoisted(() => ({execute: vi.fn(async () => [{'?column?': 1}])}));
vi.mock('@/db', () => ({getDb: () => ({execute})}));

describe('상태 확인 라우트', () => {
  afterEach(() => {
    execute.mockClear();
    vi.restoreAllMocks();
  });

  it('DB 가 답하면 200, 캐시 금지', async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ok: true, db: 'ok'});
  });

  it('DB 가 실패하면 503, 오류 내용은 응답에 안 나간다', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    execute.mockRejectedValueOnce(new Error('password authentication failed for user tracker'));
    const response = await GET();
    expect(response.status).toBe(503);
    const text = await response.text();
    expect(text).toBe(JSON.stringify({ok: false, db: 'error'}));
    expect(text).not.toContain('password');
  });
});
