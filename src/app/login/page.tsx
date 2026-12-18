import {redirect} from 'next/navigation';

import {oauthErrorMessage} from '@/components/auth/authErrors';
import {LoginForm} from '@/components/auth/LoginForm';
import {googleCredentials} from '@/server/auth';
import {getCurrentUser} from '@/server/session';

export const metadata = {title: '로그인'};
export const dynamic = 'force-dynamic';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{error?: string | string[]}>;
}) {
  if (await getCurrentUser()) redirect('/campaigns');
  const {error} = await searchParams;
  return (
    <LoginForm
      googleEnabled={googleCredentials() !== null}
      initialError={oauthErrorMessage(typeof error === 'string' ? error : undefined)}
    />
  );
}
