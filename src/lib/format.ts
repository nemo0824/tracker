/** 화면 표시용 포맷. 저장은 UTC, 표시는 한국 시간 */

const dateFormatter = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const dateTimeFormatter = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const numberFormatter = new Intl.NumberFormat('ko-KR');

/** 2026. 12. 17. */
export function formatKstDate(value: Date | string): string {
  return dateFormatter.format(typeof value === 'string' ? new Date(value) : value);
}

/** 12. 17. 14:05 (한국 시간) */
export function formatKstDateTime(value: Date | string): string {
  return dateTimeFormatter.format(typeof value === 'string' ? new Date(value) : value);
}

/** '2026-12-17' → '12/17' (차트 축) */
export function shortDay(day: string): string {
  const [, month, date] = day.split('-');
  return `${Number(month)}/${Number(date)}`;
}

export function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

/** 짧은 링크 전체 주소 */
export function shortLinkUrl(base: string, code: string): string {
  return `${base.replace(/\/+$/, '')}/r/${code}`;
}
