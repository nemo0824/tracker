'use client';

import {useState} from 'react';
import {useForm} from 'react-hook-form';

import {Alert, Button, Card, CardContent, CardHeader, Form, TextField, Title} from '@nemo0824/ui';
import {useRouter} from 'next/navigation';

import {APP_NAME} from '@/app-config';
import {loginEmailFrom} from '@/lib/adminAccount';
import {authClient} from '@/lib/auth-client';

import {authErrorMessage} from './authErrors';
import {AuthLogo} from './AuthLogo';
import {GoogleButton, OrDivider} from './GoogleButton';

interface AdminLoginValues {
  identifier: string;
  password: string;
}

/** 슈퍼어드민 아이디 로그인. 평소엔 접혀 있다 */
function AdminLoginForm({onError}: {onError: (message: string | undefined) => void}) {
  const router = useRouter();
  const form = useForm<AdminLoginValues>({
    defaultValues: {identifier: '', password: ''},
    mode: 'onTouched',
  });

  const onSubmit = form.handleSubmit(async (values) => {
    onError(undefined);
    const {error: failure} = await authClient.signIn.email({
      email: loginEmailFrom(values.identifier),
      password: values.password,
      rememberMe: true,
    });
    if (failure) {
      onError(authErrorMessage(failure));
      return;
    }
    router.replace('/campaigns');
    router.refresh();
  });

  return (
    <Form {...form}>
      <form onSubmit={onSubmit} noValidate className="gap-nemo-4 flex flex-col">
        <TextField
          control={form.control}
          name="identifier"
          label="관리자 아이디"
          autoComplete="username"
          rules={{required: '아이디를 넣어 주세요.'}}
        />
        <TextField
          control={form.control}
          name="password"
          label="비밀번호"
          type="password"
          autoComplete="current-password"
          rules={{required: '비밀번호를 넣어 주세요.'}}
        />
        <Button type="submit" variant="light" fullWidth loading={form.formState.isSubmitting}>
          관리자 로그인
        </Button>
      </form>
    </Form>
  );
}

/**
 * 로그인 화면. 회원은 구글로만(처음이면 가입 → 승인 대기), 관리자는 아이디로.
 * 구글 키가 없으면 구글 버튼 대신 안내 문구가 나온다
 */
export function LoginForm({
  googleEnabled,
  initialError,
}: {
  googleEnabled: boolean;
  /** 구글 로그인 실패로 돌아왔을 때의 문장 */
  initialError?: string;
}) {
  const [error, setError] = useState<string | undefined>(initialError);
  const [adminOpen, setAdminOpen] = useState(false);

  return (
    <main className="bg-background-body p-nemo-6 flex min-h-screen items-center justify-center">
      <Card className="w-full max-w-sm">
        <CardHeader className="gap-nemo-3 flex flex-col items-center text-center">
          <AuthLogo />
          <Title order={1} className="text-heading-h3">
            {APP_NAME}
          </Title>
          <p className="text-body-sm text-text-dimmed">홍보 링크가 데려온 사람을 셉니다.</p>
        </CardHeader>
        <CardContent className="gap-nemo-5 flex flex-col">
          {error ? (
            <Alert color="accent" role="alert">
              {error}
            </Alert>
          ) : null}
          {googleEnabled ? (
            <GoogleButton />
          ) : (
            <Alert color="warning">구글 로그인이 아직 설정되지 않았습니다.</Alert>
          )}
          <p className="text-body-sm text-text-dimmed text-center">
            처음이면 자동으로 가입되고, 관리자가 승인하면 쓸 수 있습니다.
          </p>
          <OrDivider />
          {adminOpen ? (
            <AdminLoginForm onError={setError} />
          ) : (
            <Button variant="subtle" color="gray" size="sm" onClick={() => setAdminOpen(true)}>
              관리자 로그인
            </Button>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
