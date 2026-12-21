/** 목적지 주소 검사와 조립. 목적지는 DB 에 저장한 주소로만 보낸다 (오픈 리다이렉트 방지) */

export interface Utm {
  source: string;
  medium: string;
  campaign: string;
  content?: string | null;
  term?: string | null;
}

/** SDK 가 읽는 클릭 ID 파라미터 이름 (tracker-sdk CLICK_ID_PARAM 과 같아야 한다) */
export const CLICK_ID_PARAM = 'tk_cid';

const MAX_URL_LENGTH = 2000;

/** http·https 이고 호스트가 있는 절대 주소만 목적지로 받는다. 정규화한 주소를 돌려준다 */
export function normalizeDestination(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (!url.hostname) return null;
  if (url.username || url.password) return null;
  return url.toString();
}

/**
 * 저장된 목적지에 UTM 과 클릭 ID 를 붙인다. 목적지에 이미 있던 다른 쿼리와 #해시는 그대로 둔다.
 * 클릭을 기록하지 않은 이동(요청 제한)은 clickId 가 null 이라 tk_cid 를 붙이지 않는다.
 */
export function buildDestination(destination: string, utm: Utm, clickId: string | null): string {
  const url = new URL(destination);
  const params: Array<[string, string | null | undefined]> = [
    ['utm_source', utm.source],
    ['utm_medium', utm.medium],
    ['utm_campaign', utm.campaign],
    ['utm_content', utm.content],
    ['utm_term', utm.term],
    [CLICK_ID_PARAM, clickId],
  ];
  for (const [key, value] of params) {
    if (value) url.searchParams.set(key, value);
  }
  return url.toString();
}

/** 사용자가 넣은 도메인에서 호스트만 남긴다 (https://www.Example.com/abc → www.example.com) */
export function normalizeDomain(value: string): string | null {
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return null;
  try {
    const host = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`).hostname;
    return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) || host === 'localhost' ? host : null;
  } catch {
    return null;
  }
}

/** 캠페인 이름 → utm_campaign 값. 영문·숫자·한글만 남기고 나머지는 _ 로 */
export function toCampaignSlug(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return slug || 'campaign';
}
