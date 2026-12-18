/**
 * 정기 리포트를 보낼 곳(채널). 회원이 자기 Slack·텔레그램에서 만든 값을 넣는다 — 서버 공용 키 없음.
 * 보내는 주소는 Slack 웹훅·텔레그램 API 로 고정한다(아무 주소나 넣어 서버가 대신 요청하게 만드는 것 방지).
 * 새 채널(메일 등)은 여기에 형식 하나와 send 분기 하나를 더하면 된다
 */
import {z} from 'zod';

import {deliverableAddress, getDefaultMailer} from './mail';

import type {Mailer} from './mail';

const SLACK_WEBHOOK = /^https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9_/-]{10,200}$/;
const TELEGRAM_TOKEN = /^\d{5,15}:[A-Za-z0-9_-]{30,60}$/;
const TELEGRAM_CHAT = /^(-?\d{1,20}|@[A-Za-z0-9_]{5,32})$/;
const SEND_TIMEOUT_MS = 10_000;

export const reportSettingSchema = z.discriminatedUnion('channel', [
  z.object({
    channel: z.literal('slack'),
    webhookUrl: z
      .string()
      .trim()
      .regex(
        SLACK_WEBHOOK,
        'https://hooks.slack.com/services/ 로 시작하는 웹훅 주소를 넣어 주세요.'
      ),
  }),
  z.object({
    channel: z.literal('telegram'),
    botToken: z
      .string()
      .trim()
      .regex(TELEGRAM_TOKEN, '봇 토큰 형식이 아닙니다. 예: 123456789:AA… (BotFather 가 준 값)'),
    chatId: z
      .string()
      .trim()
      .regex(TELEGRAM_CHAT, '채팅 ID 는 숫자(예: -1001234567890) 또는 @채널이름 입니다.'),
  }),
  // 받는 주소는 저장하지 않는다: 보낼 때마다 사이트 주인의 로그인 메일을 읽는다(메일을 바꿔도 따라감)
  z.object({channel: z.literal('email')}),
]);

export type ReportSetting = z.infer<typeof reportSettingSchema>;
export type ReportChannel = ReportSetting['channel'];

/** DB 의 (report_channel, report_config) → 설정. 형식이 깨졌으면 null */
export function parseStoredSetting(channel: string | null, config: unknown): ReportSetting | null {
  if (!channel || !config || typeof config !== 'object') return null;
  const parsed = reportSettingSchema.safeParse({...config, channel});
  return parsed.success ? parsed.data : null;
}

/** DB 에 넣을 모양 (channel 은 컬럼이 따로) */
export function toStoredConfig(setting: ReportSetting): Record<string, string> {
  if (setting.channel === 'slack') return {webhookUrl: setting.webhookUrl};
  if (setting.channel === 'email') return {};
  return {botToken: setting.botToken, chatId: setting.chatId};
}

/** 화면 표시용: 비밀 값은 끝 4자리만. 메일은 본인 화면에만 보이므로 주소 그대로 */
export function describeSetting(setting: ReportSetting, recipient?: string | null): string {
  const tail = (value: string) => `…${value.slice(-4)}`;
  if (setting.channel === 'slack') return `Slack 웹훅 ${tail(setting.webhookUrl)}`;
  if (setting.channel === 'email') return `메일 ${recipient ?? '(받을 주소 없음)'}`;
  return `텔레그램 봇 ${tail(setting.botToken)} · 채팅 ${setting.chatId}`;
}

export type Fetcher = (input: string, init: RequestInit) => Promise<Response>;
export type SendResult = {ok: true} | {ok: false; error: string};

export interface SendDeps {
  fetcher?: Fetcher;
  /** 메일 발송기. 생략하면 환경변수(SMTP_URL)로 만든 기본값, null 이면 "설정 없음" */
  mailer?: Mailer | null;
  /** 메일 받을 주소 (사이트 주인의 로그인 메일) */
  recipient?: string | null;
}

export async function sendReport(
  setting: ReportSetting,
  text: string,
  deps: SendDeps = {}
): Promise<SendResult> {
  if (setting.channel === 'email') {
    const mailer = deps.mailer === undefined ? getDefaultMailer() : deps.mailer;
    if (!mailer) {
      return {ok: false, error: '서버에 메일 발송 설정(SMTP)이 없습니다. 관리자에게 알려 주세요.'};
    }
    const to = deliverableAddress(deps.recipient);
    if (!to)
      return {
        ok: false,
        error: '받을 수 있는 메일 주소가 없습니다. 구글 계정으로 로그인해 주세요.',
      };
    try {
      const [subject = 'Tracker 리포트', ...rest] = text.split('\n');
      await mailer({to, subject, text: rest.join('\n').trim() || subject});
      return {ok: true};
    } catch {
      // 오류 문구엔 SMTP 주소·계정이 섞일 수 있어 그대로 돌려주지 않는다
      return {ok: false, error: '메일을 보내지 못했습니다. 잠시 뒤 다시 시도해 주세요.'};
    }
  }
  const fetcher = deps.fetcher ?? fetch;
  const request =
    setting.channel === 'slack'
      ? {url: setting.webhookUrl, body: {text}}
      : {
          url: `https://api.telegram.org/bot${setting.botToken}/sendMessage`,
          body: {chat_id: setting.chatId, text, disable_web_page_preview: true},
        };
  try {
    const response = await fetcher(request.url, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(request.body),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    if (response.ok) return {ok: true};
    // 응답 본문엔 토큰이 섞일 수 있어 상태 코드만 돌려준다
    return {
      ok: false,
      error: `받는 쪽이 거절했습니다 (HTTP ${response.status}). 값을 확인해 주세요.`,
    };
  } catch {
    return {ok: false, error: '보내지 못했습니다. 잠시 뒤 다시 시도해 주세요.'};
  }
}
