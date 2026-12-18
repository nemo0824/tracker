/**
 * 정기 리포트 주기(매일·매주·매월)의 날짜 계산. 모두 한국 날짜(YYYY-MM-DD) 기준, DB 를 모르는 순수 함수.
 *
 * - 담는 기간: 매일 = 어제 하루, 매주 = 지난 7일(어제까지), 매월 = 지난달 1일~말일
 * - 보내는 날: 타이머는 매일 09:00 에 돈다. 이번 주기(오늘 / 이번 주 월요일부터 / 이번 달 1일부터)에
 *   아직 안 보냈으면 보낸다. 단 한 번도 보낸 적 없는 사이트는 주기 첫날(월요일·1일)까지 기다린다
 *   — "매주 월요일" 을 고른 사람이 수요일에 저장했다고 목요일에 받지 않게.
 *   서버가 꺼져 그날을 놓쳤으면(이미 보낸 적 있는 사이트) 다음 실행에서 따라잡는다.
 */
import {kstDate} from '../redirect/clickRules';

export const REPORT_FREQUENCIES = ['daily', 'weekly', 'monthly'] as const;
export type ReportFrequency = (typeof REPORT_FREQUENCIES)[number];

export const FREQUENCY_LABEL: Record<ReportFrequency, string> = {
  daily: '매일',
  weekly: '매주 월요일',
  monthly: '매월 1일',
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** 'YYYY-MM-DD' 에 n일을 더한 날짜 (달력 계산만, 시간대와 무관) */
function addDays(day: string, n: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  return new Date(date.getTime() + n * DAY_MS).toISOString().slice(0, 10);
}

/** 그 날짜가 속한 주의 월요일 */
function mondayOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0=일 … 6=토
  return addDays(day, -((weekday + 6) % 7));
}

/** 리포트에 담는 기간 (양 끝 포함) */
export function reportPeriod(frequency: ReportFrequency, now: Date): {from: string; to: string} {
  const today = kstDate(now);
  const yesterday = addDays(today, -1);
  if (frequency === 'daily') return {from: yesterday, to: yesterday};
  if (frequency === 'weekly') return {from: addDays(yesterday, -6), to: yesterday};
  const thisMonthStart = `${today.slice(0, 7)}-01`;
  const lastMonthEnd = addDays(thisMonthStart, -1);
  return {from: `${lastMonthEnd.slice(0, 7)}-01`, to: lastMonthEnd};
}

/** 지금이 속한 주기의 첫날 */
function periodStart(frequency: ReportFrequency, today: string): string {
  if (frequency === 'daily') return today;
  if (frequency === 'weekly') return mondayOf(today);
  return `${today.slice(0, 7)}-01`;
}

/** 오늘 실행에서 이 사이트에 보낼지 */
export function isReportDue(
  frequency: ReportFrequency,
  lastSentAt: Date | null,
  now: Date
): boolean {
  const today = kstDate(now);
  const start = periodStart(frequency, today);
  if (lastSentAt && kstDate(lastSentAt) >= start) return false; // 이번 주기에 이미 보냄
  if (!lastSentAt) return today === start; // 처음이면 주기 첫날에만
  return true; // 지난 주기에 보냈고 이번 주기는 아직 → 보냄 (놓친 날 따라잡기 포함)
}

/** 리포트 첫 줄의 제목과 기간 표시 */
export function periodTitle(frequency: ReportFrequency, from: string, to: string): string {
  const short = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
  if (frequency === 'daily') return `일간 리포트 · ${short(from)}`;
  if (frequency === 'weekly') return `주간 리포트 · ${short(from)} ~ ${short(to)}`;
  return `월간 리포트 · ${from.slice(0, 4)}년 ${Number(from.slice(5, 7))}월`;
}

export function isReportFrequency(value: unknown): value is ReportFrequency {
  return typeof value === 'string' && (REPORT_FREQUENCIES as readonly string[]).includes(value);
}
