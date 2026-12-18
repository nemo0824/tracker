/** SDK 수집 주소. 본문은 text/plain JSON (사전 요청이 생기지 않는 형식) */
import {getDb} from '@/db';
import {CORS_HEADERS, handleCollect} from '@/server/collect/handler';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: Request) {
  return handleCollect(getDb(), request);
}

/** 다른 클라이언트가 application/json 으로 보내 사전 요청이 와도 막히지 않게 */
export function OPTIONS() {
  return new Response(null, {status: 204, headers: CORS_HEADERS});
}
