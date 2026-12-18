/** 클릭 판정 규칙: 고유 클릭 10분, 방문자 해시, 짧은 링크 코드 */
import {createHash, randomInt} from 'node:crypto';

/** 같은 기기가 같은 링크를 이 시간 안에 다시 누르면 고유 클릭으로 세지 않는다 (방문 10분 규칙과 통일) */
export const UNIQUE_CLICK_WINDOW_MS = 10 * 60 * 1000;

/** 직전 클릭으로부터 10분이 "넘게" 지났으면 고유 클릭. 직전 클릭이 없어도 고유 */
export function isUniqueClick(previousClickAt: Date | null, now: Date): boolean {
  if (!previousClickAt) return true;
  return now.getTime() - previousClickAt.getTime() > UNIQUE_CLICK_WINDOW_MS;
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 한국 시간 기준 날짜 (YYYY-MM-DD) */
export function kstDate(now: Date): string {
  return new Date(now.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * IP 원문 대신 저장하는 기기 식별값. 날짜를 섞어 하루가 지나면 같은 사람도 다른 값이 된다 (추적 최소화).
 * 그래서 자정을 걸친 10분 안 재클릭은 고유 클릭으로 한 번 더 셀 수 있다 (알려진 한계)
 */
export function visitorHash(input: {
  salt: string;
  ip: string;
  userAgent: string;
  now: Date;
}): string {
  return createHash('sha256')
    .update(`${input.salt}|${kstDate(input.now)}|${input.ip}|${input.userAgent}`)
    .digest('hex');
}

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
export const CODE_LENGTH = 7;

/** 짧은 링크 코드 (base62 7자 ≈ 3.5조 가지). 겹치면 부르는 쪽에서 다시 만든다 */
export function generateCode(random: (max: number) => number = randomInt): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += BASE62[random(BASE62.length)];
  return code;
}

export const CODE_PATTERN = /^[0-9A-Za-z]{7}$/;

/** 프록시(Caddy 등)가 붙인 x-forwarded-for 의 첫 값 → 없으면 x-real-ip */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return headers.get('x-real-ip')?.trim() ?? '';
}

/** CDN·호스팅이 붙여 주는 국가 헤더. 없으면 null (VM 직접 운영이면 비어 있다) */
export function countryFromHeaders(headers: Headers): string | null {
  const value =
    headers.get('cf-ipcountry') ?? headers.get('x-vercel-ip-country') ?? headers.get('x-country');
  if (!value || !/^[A-Za-z]{2}$/.test(value)) return null;
  return value.toUpperCase();
}
