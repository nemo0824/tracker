/** better-auth 가 쓰는 주소 (/api/auth/sign-in/email 등) */
import {getAuth} from '@/server/auth';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  return getAuth().handler(request);
}

export function POST(request: Request) {
  return getAuth().handler(request);
}
