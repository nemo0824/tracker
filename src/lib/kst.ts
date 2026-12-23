/** 한국 날짜 계산. DB·서버 코드를 모르는 순수 함수라 화면에서도 쓸 수 있다 (저장은 UTC, 하루의 경계는 한국 시간) */

export const DAY_MS = 24 * 60 * 60 * 1000;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 한국 시간 기준 날짜 (YYYY-MM-DD) */
export function kstDate(now: Date): string {
  return new Date(now.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/** 오늘을 포함한 최근 n일의 한국 날짜 (오래된 날부터) */
export function lastKstDays(now: Date, n: number): string[] {
  return Array.from({length: n}, (_, i) => kstDate(new Date(now.getTime() - (n - 1 - i) * DAY_MS)));
}

/** 한국 날짜(YYYY-MM-DD)의 0시 */
export function kstDayStart(day: string): Date {
  return new Date(`${day}T00:00:00+09:00`);
}
