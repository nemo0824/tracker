'use client';

import {useState} from 'react';
import {useWatch} from 'react-hook-form';

import {Alert, Button, PasswordInput, SegmentedControl, TextInput, toast} from '@nemo0824/ui';
import {useRouter} from 'next/navigation';

import {ACTION_FAILED, runAction, useActionForm} from '@/components/common/useActionForm';
import {formatKstDateTime} from '@/lib/format';
import {
  clearReportSettingAction,
  saveReportSettingAction,
  sendTestReportAction,
  setReportFrequencyAction,
} from '@/server/actions';
import {FREQUENCY_LABEL, REPORT_FREQUENCIES} from '@/server/report/period';

import {ChannelGuide} from './ChannelGuide';

import type {ActionResult} from '@/server/actions';
import type {ReportChannel} from '@/server/report/channels';
import type {ReportFrequency} from '@/server/report/period';

/** 채널마다 쓰는 칸이 다르다. 채널을 오가도 적던 값은 남고, 보낼 때 고른 채널의 값만 보낸다 */
interface ReportValues {
  channel: ReportChannel;
  webhookUrl: string;
  botToken: string;
  chatId: string;
}

function saveReport({channel, webhookUrl, botToken, chatId}: ReportValues) {
  if (channel === 'slack') return saveReportSettingAction({channel, webhookUrl});
  if (channel === 'email') return saveReportSettingAction({channel});
  return saveReportSettingAction({channel, botToken, chatId});
}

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
  const {
    form,
    onSubmit,
    error,
    pending: saving,
  } = useActionForm({
    defaultValues: {
      channel: report?.channel ?? 'slack',
      webhookUrl: '',
      botToken: '',
      chatId: '',
    },
    action: (values: ReportValues) => saveReport(values),
    onSuccess: ({values, form: savedForm}) => {
      toast.success('받을 곳을 저장했습니다. 시험 발송으로 확인해 보세요.');
      // 고른 채널은 두고 비밀 값만 비운다
      savedForm.reset({channel: values.channel, webhookUrl: '', botToken: '', chatId: ''});
      router.refresh();
    },
    failMessage: ACTION_FAILED,
  });
  const channel = useWatch({control: form.control, name: 'channel'});
  const [running, setRunning] = useState<'test' | 'clear' | 'frequency' | null>(null);

  /** 저장이 아닌 버튼들. 실패 이유는 폼과 같은 자리에 보인다 */
  const run = async (
    kind: 'test' | 'clear' | 'frequency',
    action: () => Promise<ActionResult>,
    done: string
  ) => {
    setRunning(kind);
    form.clearErrors('root');
    const result = await runAction(action, ACTION_FAILED);
    setRunning(null);
    if (!result.ok) {
      form.setError('root', {message: result.error});
      return;
    }
    toast.success(done);
    if (kind === 'clear') {
      form.reset({channel: form.getValues('channel'), webhookUrl: '', botToken: '', chatId: ''});
      router.refresh();
    }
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
          disabled={running === 'frequency'}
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

      <form onSubmit={onSubmit} className="gap-nemo-4 flex flex-col">
        <SegmentedControl
          aria-label="받을 곳"
          value={channel}
          onChange={(value) => form.setValue('channel', value as ReportChannel)}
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
            {...form.register('webhookUrl')}
          />
        ) : (
          <div className="gap-nemo-3 grid sm:grid-cols-2">
            <PasswordInput
              label="봇 토큰"
              description="텔레그램 @BotFather 에서 /newbot 으로 받은 값"
              required
              autoComplete="off"
              {...form.register('botToken')}
            />
            <TextInput
              label="채팅 ID"
              description="봇을 넣은 대화방 ID (예: -1001234567890) 또는 @채널이름"
              required
              {...form.register('chatId')}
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
                loading={running === 'clear'}
                onClick={() => run('clear', clearReportSettingAction, '정기 리포트를 껐습니다.')}
              >
                끄기
              </Button>
              <Button
                type="button"
                variant="default"
                loading={running === 'test'}
                onClick={() =>
                  run('test', sendTestReportAction, '시험 발송했습니다. 받은 곳을 확인하세요.')
                }
              >
                지금 시험 발송
              </Button>
            </>
          ) : null}
          <Button type="submit" loading={saving}>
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
