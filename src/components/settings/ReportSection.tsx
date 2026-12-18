'use client';

import {useState} from 'react';

import {Alert, Button, PasswordInput, SegmentedControl, TextInput, toast} from '@nemo0824/ui';
import {useRouter} from 'next/navigation';

import {formatKstDateTime} from '@/lib/format';
import {
  clearReportSettingAction,
  saveReportSettingAction,
  sendTestReportAction,
  setReportFrequencyAction,
} from '@/server/actions';
import {FREQUENCY_LABEL, REPORT_FREQUENCIES} from '@/server/report/period';

import {ChannelGuide} from './ChannelGuide';

import type {ReportChannel} from '@/server/report/channels';
import type {ReportFrequency} from '@/server/report/period';

const failMessage = '처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';

/** 메일 채널을 쓸 수 있는지: 서버에 SMTP 설정이 있고, 이 계정에 받을 수 있는 주소가 있어야 한다 */
export interface MailOption {
  available: boolean;
  /** 로그인 메일 (본인 화면에만 보인다). 받을 수 없는 주소면 null */
  address: string | null;
}

export interface ReportState {
  channel: ReportChannel;
  /** 비밀 값은 끝 4자리만 (서버가 만든 설명) */
  description: string;
  lastSentAt: string | null;
}

/** 주기마다 담는 기간 (화면 안내용) */
const PERIOD_HINT: Record<ReportFrequency, string> = {
  daily: '어제 하루',
  weekly: '지난 7일',
  monthly: '지난달 한 달',
};

/**
 * 정기 리포트: 고른 주기(매일·매주 월·매월 1일, 오전 9시)마다 클릭·방문·전환을 Slack · 텔레그램 · 메일로.
 * 값은 회원이 자기 워크스페이스·봇에서 만든다. 저장된 비밀 값은 다시 보여 주지 않는다(바꿀 땐 새로 넣기).
 * 메일은 입력할 것 없이 로그인 메일로 보낸다
 */
export function ReportSection({
  report,
  frequency,
  mail,
}: {
  report: ReportState | null;
  frequency: ReportFrequency;
  mail: MailOption;
}) {
  const mailUsable = mail.available && mail.address !== null;
  const router = useRouter();
  const [channel, setChannel] = useState<ReportChannel>(report?.channel ?? 'slack');
  const [webhookUrl, setWebhookUrl] = useState('');
  const [botToken, setBotToken] = useState('');
  const [chatId, setChatId] = useState('');
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState<'save' | 'test' | 'clear' | 'frequency' | null>(null);

  const run = async (
    kind: 'save' | 'test' | 'clear' | 'frequency',
    action: () => Promise<{ok: boolean; error?: string}>,
    done: string
  ) => {
    setPending(kind);
    setError(undefined);
    try {
      const result = await action();
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(done);
      if (kind !== 'test' && kind !== 'frequency') {
        setWebhookUrl('');
        setBotToken('');
        setChatId('');
        router.refresh();
      }
    } catch {
      setError(failMessage);
    } finally {
      setPending(null);
    }
  };

  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void run(
      'save',
      () =>
        saveReportSettingAction(
          channel === 'slack'
            ? {channel, webhookUrl}
            : channel === 'email'
              ? {channel}
              : {channel, botToken, chatId}
        ),
      '받을 곳을 저장했습니다. 시험 발송으로 확인해 보세요.'
    );
  };

  return (
    <div className="gap-nemo-4 flex flex-col">
      {report ? (
        <Alert color="success">
          {report.description}에 {FREQUENCY_LABEL[frequency]} 오전 9시에 보내는 중
          {report.lastSentAt
            ? ` · 마지막 발송 ${formatKstDateTime(new Date(report.lastSentAt))}`
            : ' · 아직 보낸 적 없음'}
        </Alert>
      ) : (
        <p className="text-body-sm text-text-dimmed">
          받을 곳을 저장하면 {FREQUENCY_LABEL[frequency]} 오전 9시에 {PERIOD_HINT[frequency]}{' '}
          클릭·방문·전환과 캠페인 상위 5개를 보냅니다.
        </p>
      )}

      <div className="gap-nemo-2 flex flex-col">
        <span className="text-body-sm text-text-title font-semibold">보내는 주기</span>
        <SegmentedControl
          aria-label="보내는 주기"
          value={frequency}
          disabled={pending === 'frequency'}
          onChange={(value) => {
            const next = value as ReportFrequency;
            void run(
              'frequency',
              () => setReportFrequencyAction(next),
              `${FREQUENCY_LABEL[next]} 오전 9시에 ${PERIOD_HINT[next]} 숫자를 보냅니다.`
            ).then(() => router.refresh());
          }}
          data={REPORT_FREQUENCIES.map((value) => ({label: FREQUENCY_LABEL[value], value}))}
        />
        <p className="text-body-sm text-text-dimmed">
          {PERIOD_HINT[frequency]} 숫자를 담습니다. 처음 저장했다면 다음 주기 첫날부터 보냅니다 —
          바로 확인하려면 지금 시험 발송을 누르세요.
        </p>
      </div>

      <form onSubmit={save} className="gap-nemo-4 flex flex-col">
        <SegmentedControl
          aria-label="받을 곳"
          value={channel}
          onChange={(value) => setChannel(value as ReportChannel)}
          data={[
            {label: 'Slack', value: 'slack'},
            {label: '텔레그램', value: 'telegram'},
            {label: '메일', value: 'email', disabled: !mailUsable && report?.channel !== 'email'},
          ]}
        />
        {channel === 'email' ? (
          <p className="text-body-sm text-text-dimmed">
            {mailUsable
              ? `${mail.address} 로 보냅니다. 입력할 것은 없습니다.`
              : mail.available
                ? '이 계정은 받을 수 있는 메일 주소가 없습니다. 구글 계정으로 로그인해 주세요.'
                : '서버에 메일 발송 설정이 아직 없습니다. (관리자가 SMTP 를 연결하면 켜집니다)'}
          </p>
        ) : channel === 'slack' ? (
          <PasswordInput
            label="Slack 웹훅 주소"
            description="https://hooks.slack.com/services/… — 만드는 법은 아래"
            required
            autoComplete="off"
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
          />
        ) : (
          <div className="gap-nemo-3 grid sm:grid-cols-2">
            <PasswordInput
              label="봇 토큰"
              description="텔레그램 @BotFather 에서 /newbot 으로 받은 값"
              required
              autoComplete="off"
              value={botToken}
              onChange={(e) => setBotToken(e.target.value)}
            />
            <TextInput
              label="채팅 ID"
              description="봇을 넣은 대화방 ID (예: -1001234567890) 또는 @채널이름"
              required
              value={chatId}
              onChange={(e) => setChatId(e.target.value)}
            />
          </div>
        )}
        {channel !== 'email' ? (
          // 연결 전엔 펼쳐서, 이미 연결했으면 접어서 (채널을 바꾸면 새로 펼쳐지도록 key)
          <ChannelGuide key={channel} channel={channel} defaultOpen={report === null} />
        ) : null}
        <div className="gap-nemo-2 flex flex-wrap justify-end">
          {report ? (
            <>
              <Button
                type="button"
                variant="subtle"
                color="accent"
                loading={pending === 'clear'}
                onClick={() => run('clear', clearReportSettingAction, '정기 리포트를 껐습니다.')}
              >
                끄기
              </Button>
              <Button
                type="button"
                variant="default"
                loading={pending === 'test'}
                onClick={() =>
                  run('test', sendTestReportAction, '시험 발송했습니다. 받은 곳을 확인하세요.')
                }
              >
                지금 시험 발송
              </Button>
            </>
          ) : null}
          <Button type="submit" loading={pending === 'save'}>
            {report ? '바꿔서 저장' : '저장'}
          </Button>
        </div>
      </form>
      {error ? (
        <p role="alert" className="text-body-sm text-text-accent-default">
          {error}
        </p>
      ) : null}
    </div>
  );
}
