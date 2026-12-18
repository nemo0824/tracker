/** 짧은 링크의 바깥 주소. APP_URL 이 있으면 그것, 없으면 요청 호스트 (개발용) */
import {headers} from 'next/headers';

export async function getPublicBaseUrl(): Promise<string> {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:4200';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}`;
}
