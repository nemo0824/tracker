/**
 * 슈퍼어드민 계정 규칙 (로그인 화면·서버가 함께 쓴다).
 * 관리자는 이메일 대신 아이디(예: nemo0824)로 로그인한다. 내부에서는 `아이디@admin.invalid` 이메일로 저장한다.
 * `.invalid` 는 인터넷 표준(RFC 2606)이 "절대 존재하지 않는 도메인"으로 예약해 둔 이름이라 실제 메일과 겹치지 않고,
 * 웹 가입에서는 이 도메인을 막아 둔다 → 관리자 계정은 서버가 시작할 때만 만들어진다 (src/server/members.ts)
 */
export const ADMIN_EMAIL_DOMAIN = 'admin.invalid';

export const ADMIN_ID_PATTERN = /^[a-z0-9_.-]{3,32}$/;

export function adminEmail(id: string): string {
  return `${id.trim().toLowerCase()}@${ADMIN_EMAIL_DOMAIN}`;
}

export function isReservedAdminEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith(`@${ADMIN_EMAIL_DOMAIN}`);
}

/** 로그인 칸 입력 → 실제 로그인 이메일. `@` 가 없으면 관리자 아이디로 본다 */
export function loginEmailFrom(identifier: string): string {
  const value = identifier.trim();
  return value.includes('@') ? value : adminEmail(value);
}
