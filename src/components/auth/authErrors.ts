/** 구글 로그인이 실패해 /login?error=코드 로 돌아왔을 때의 문장 */
export function oauthErrorMessage(code: string | undefined): string | undefined {
  if (!code) return undefined;
  switch (code) {
    case 'unable_to_link_account':
    case 'account_not_linked':
      return '이 주소는 예전 방식(이메일)으로 가입돼 있어 구글로 연결할 수 없습니다. 관리자에게 문의해 주세요.';
    case 'email_not_found':
    case 'email_not_verified':
      return '구글 계정의 이메일을 확인할 수 없습니다. 다른 구글 계정으로 시도해 주세요.';
    default:
      return '구글 로그인에 실패했습니다. 다시 시도해 주세요.';
  }
}

/** better-auth 오류를 사용자에게 보여 줄 문장으로 */
export function authErrorMessage(error: {
  code?: string;
  status?: number;
  message?: string;
}): string {
  if (error.status === 429) return '시도가 너무 많습니다. 1분 뒤에 다시 해 주세요.';
  switch (error.code) {
    case 'INVALID_EMAIL_OR_PASSWORD':
      return '아이디 또는 비밀번호가 맞지 않습니다.';
    case 'GOOGLE_ONLY':
      return '관리자 계정이 아닙니다. 회원은 Google로 로그인해 주세요.';
    case 'USER_ALREADY_EXISTS':
    case 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL':
      return '이미 가입된 이메일입니다. 로그인해 주세요.';
    case 'PASSWORD_TOO_SHORT':
      return '비밀번호가 너무 짧습니다.';
    case 'INVALID_EMAIL':
      return '이메일 형식을 확인해 주세요.';
    default:
      return '처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';
  }
}
