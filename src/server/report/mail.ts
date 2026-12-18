/**
 * 리포트 메일 발송. 메일 서비스는 아무거나 — SMTP 주소 하나(`SMTP_URL`)만 받는다.
 *   예: smtps://아이디:비밀번호@smtp.example.com:465
 * 받는 주소는 회원의 로그인(구글) 메일. 서버 공용 발신 주소는 `REPORT_MAIL_FROM`.
 * 둘 중 하나라도 없으면 메일 채널을 쓸 수 없다(설정 화면에서 꺼진 채로 보인다)
 */
import nodemailer from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

/** 보내기만 하는 함수. 테스트에선 가짜를 넣는다 */
export type Mailer = (message: MailMessage) => Promise<void>;

/** nodemailer 의 sendMail 중 우리가 쓰는 모양만 */
export interface MailTransport {
  sendMail(message: {from: string; to: string; subject: string; text: string}): Promise<unknown>;
}

/** SMTP 서버가 답하지 않을 때 시험 발송 버튼이 몇 분씩 멈추지 않게 */
const SEND_TIMEOUT_MS = 20_000;

export function createMailer(
  transport: MailTransport,
  from: string,
  timeoutMs = SEND_TIMEOUT_MS
): Mailer {
  return async ({to, subject, text}) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        transport.sendMail({from, to, subject, text}),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('메일 서버 응답 시간 초과')), timeoutMs);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  };
}

export function mailConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.SMTP_URL?.trim() && env.REPORT_MAIL_FROM?.trim());
}

const globalForMail = globalThis as unknown as {trackerMailer?: Mailer | null};

/** 환경변수로 만든 기본 발송기 (한 번 만들어 재사용). 설정이 없으면 null */
export function getDefaultMailer(): Mailer | null {
  if (globalForMail.trackerMailer !== undefined) return globalForMail.trackerMailer;
  const url = process.env.SMTP_URL?.trim();
  const from = process.env.REPORT_MAIL_FROM?.trim();
  globalForMail.trackerMailer =
    url && from ? createMailer(nodemailer.createTransport(url), from) : null;
  return globalForMail.trackerMailer;
}

/**
 * 받을 수 있는 주소인지. 슈퍼어드민의 내부 주소(`…@admin.invalid`)처럼
 * 예약된 최상위 도메인(.invalid · .test · .example · .localhost)은 받을 수 없으므로 null
 */
export function deliverableAddress(email: string | null | undefined): string | null {
  if (!email) return null;
  const trimmed = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return null;
  if (/\.(invalid|test|example|localhost)$/i.test(trimmed)) return null;
  return trimmed;
}
