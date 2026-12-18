import {redirect} from 'next/navigation';

import {getCurrentUser} from '@/server/session';

// 로그인 쿠키를 보므로 빌드 때 미리 만들지 않는다
export const dynamic = 'force-dynamic';

/** 첫 화면: 로그인했으면 캠페인 목록, 아니면 로그인 */
export default async function HomePage() {
  const current = await getCurrentUser();
  redirect(current ? '/campaigns' : '/login');
}
