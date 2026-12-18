/** 짧은 링크: 클릭을 기록하고 저장된 목적지로 302 */
import {getDb} from '@/db';
import {handleRedirect} from '@/server/redirect/handler';

export const dynamic = 'force-dynamic';

function clickSalt(): string {
  const salt = process.env.CLICK_HASH_SALT;
  if (salt) return salt;
  if (process.env.NODE_ENV === 'production')
    throw new Error('CLICK_HASH_SALT 환경변수가 필요합니다');
  return 'dev-only-salt';
}

type Params = {params: Promise<{code: string}>};

export async function GET(request: Request, {params}: Params) {
  const {code} = await params;
  return handleRedirect(getDb(), request, code, {salt: clickSalt()});
}

/** 링크 확인용 HEAD 요청도 봇으로 기록하고 같은 응답을 준다 */
export async function HEAD(request: Request, {params}: Params) {
  const {code} = await params;
  return handleRedirect(getDb(), request, code, {salt: clickSalt()});
}
