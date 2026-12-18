import {describe, expect, it} from 'vitest';

import {isReportDue, periodTitle, reportPeriod} from '../report/period';

/** 한국 시간으로 적은 시각 */
const kst = (local: string) => new Date(`${local}+09:00`);

describe('reportPeriod — 담는 기간', () => {
  it('매일은 어제 하루, 매주는 어제까지 7일', () => {
    const now = kst('2026-12-17T09:00:00');
    expect(reportPeriod('daily', now)).toEqual({from: '2026-12-16', to: '2026-12-16'});
    expect(reportPeriod('weekly', now)).toEqual({from: '2026-12-10', to: '2026-12-16'});
  });

  it('매월은 한국 날짜 기준 지난달 (UTC 로는 아직 12월인 1월 1일 새벽도)', () => {
    expect(reportPeriod('monthly', kst('2027-01-01T00:30:00'))).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(reportPeriod('monthly', kst('2027-03-01T09:00:00'))).toEqual({
      from: '2027-02-01',
      to: '2027-02-28',
    });
  });

  it('한국 자정 직후는 이미 다음 날이다', () => {
    expect(reportPeriod('daily', kst('2026-12-18T00:05:00'))).toEqual({
      from: '2026-12-17',
      to: '2026-12-17',
    });
  });
});

describe('isReportDue — 오늘 보낼지', () => {
  const monday = kst('2026-12-21T09:00:00');
  const thursday = kst('2026-12-24T09:00:00');

  it('처음 받는 사이트는 주기 첫날(월요일·1일)에만', () => {
    expect(isReportDue('weekly', null, thursday)).toBe(false);
    expect(isReportDue('weekly', null, monday)).toBe(true);
    expect(isReportDue('monthly', null, kst('2026-12-15T09:00:00'))).toBe(false);
    expect(isReportDue('monthly', null, kst('2027-01-01T09:00:00'))).toBe(true);
    expect(isReportDue('daily', null, thursday)).toBe(true);
  });

  it('이번 주기에 이미 보냈으면 안 보낸다', () => {
    expect(isReportDue('weekly', kst('2026-12-21T09:01:00'), thursday)).toBe(false);
    expect(isReportDue('daily', kst('2026-12-24T09:01:00'), thursday)).toBe(false);
    expect(isReportDue('monthly', kst('2026-12-01T09:00:00'), kst('2026-12-31T09:00:00'))).toBe(
      false
    );
  });

  it('월요일을 놓쳤으면(서버가 꺼져 있었으면) 그 주 안에 따라잡는다', () => {
    expect(isReportDue('weekly', kst('2026-12-14T09:00:00'), kst('2026-12-22T09:00:00'))).toBe(
      true
    );
  });

  it('주 경계: 일요일 밤에 보냈어도 월요일은 새 주', () => {
    expect(isReportDue('weekly', kst('2026-12-20T23:59:00'), monday)).toBe(true);
  });
});

describe('periodTitle', () => {
  it('주기마다 제목과 기간 표시가 다르다', () => {
    expect(periodTitle('daily', '2026-12-16', '2026-12-16')).toBe('일간 리포트 · 12/16');
    expect(periodTitle('weekly', '2026-12-10', '2026-12-16')).toBe('주간 리포트 · 12/10 ~ 12/16');
    expect(periodTitle('monthly', '2026-12-01', '2026-12-31')).toBe('월간 리포트 · 2026년 12월');
  });
});
