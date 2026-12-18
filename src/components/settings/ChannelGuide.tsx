'use client';

import {Code} from '@nemo0824/ui';

import {SLACK_APPS_URL, SLACK_REPORT_MANIFEST} from '@/lib/slackManifest';

import {CopyField} from './CopyField';

import type {ReactNode} from 'react';

/**
 * 받을 곳(Slack·텔레그램) 값을 만드는 단계별 안내. 정기 리포트 입력칸 아래에 접어서 둔다.
 * 아직 연결 전이면 펼친 채로 보여 준다 (처음 온 회원이 바로 따라 하게)
 */
export function ChannelGuide({
  channel,
  defaultOpen,
}: {
  channel: 'slack' | 'telegram';
  defaultOpen: boolean;
}) {
  return (
    <details
      open={defaultOpen}
      className="border-border-default bg-background-gray-light px-nemo-4 py-nemo-3 rounded-md border"
    >
      <summary className="text-body-sm text-text-title cursor-pointer font-semibold">
        {channel === 'slack' ? 'Slack 웹훅 주소 만드는 법' : '텔레그램 봇 토큰·채팅 ID 만드는 법'}
      </summary>
      <div className="mt-nemo-3 gap-nemo-3 text-body-sm text-text-default flex flex-col">
        {channel === 'slack' ? <SlackSteps /> : <TelegramSteps />}
      </div>
    </details>
  );
}

function Steps({children}: {children: ReactNode}) {
  return <ol className="gap-nemo-3 flex list-decimal flex-col pl-5">{children}</ol>;
}

function ExternalLink({href, children}: {href: string; children: ReactNode}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="text-text-link underline underline-offset-2"
    >
      {children}
    </a>
  );
}

function SlackSteps() {
  return (
    <>
      <Steps>
        <li>
          <ExternalLink href={SLACK_APPS_URL}>api.slack.com/apps</ExternalLink> →{' '}
          <b>Create New App</b> → <b>From a manifest</b>(설정 붙여 넣기) → 리포트를 받을
          워크스페이스를 고릅니다.
        </li>
        <li className="gap-nemo-2 flex flex-col">
          <span>
            입력칸 내용을 모두 지우고 아래를 그대로 붙여 넣습니다(형식은 <b>YAML</b>). → <b>Next</b>{' '}
            → <b>Create</b>
          </span>
          <Code block className="text-label-xs whitespace-pre">
            {SLACK_REPORT_MANIFEST}
          </Code>
          <div>
            <CopyField value={SLACK_REPORT_MANIFEST} label="Slack 앱 설정 복사" />
          </div>
        </li>
        <li>
          왼쪽 메뉴 <b>Incoming Webhooks</b> → 맨 위 스위치를 <b>On</b> → 맨 아래{' '}
          <b>Add New Webhook</b> → 리포트를 받을 <b>채널</b>을 고르고 <b>Allow</b>.
          <br />
          <span className="text-text-dimmed">
            메뉴가 안 보이면 주소창에 <Code>api.slack.com/apps/앱ID/incoming-webhooks</Code> (앱 ID
            는 Basic Information → App ID, <Code>A0…</Code>로 시작)
          </span>
        </li>
        <li>
          표에 생긴 <Code>https://hooks.slack.com/services/…</Code> 줄의 <b>Copy</b> → 위 칸에 붙여
          넣고 <b>저장</b> → <b>지금 시험 발송</b>.
        </li>
      </Steps>
      <ul className="text-text-dimmed gap-nemo-1 flex list-disc flex-col pl-5">
        <li>비공개 채널이 목록에 없으면 Slack 에서 그 채널에 먼저 들어간 뒤 다시 고릅니다.</li>
        <li>워크스페이스가 관리자 승인제면 승인 요청이 갑니다. 승인돼야 주소가 생깁니다.</li>
        <li>
          이 주소만 있으면 누구나 그 채널에 글을 쓸 수 있습니다. 채팅·문서에 붙이지 말고, 새어
          나갔으면 같은 화면에서 지우고 새로 만들어 다시 저장하세요.
        </li>
        <li>
          채널을 동료와 같이 본다면 캠페인 화면 → 공유로 링크를 만들어 두세요. 리포트에 로그인 없이
          보는 주소가 붙습니다.
        </li>
      </ul>
    </>
  );
}

function TelegramSteps() {
  return (
    <>
      <Steps>
        <li>
          텔레그램에서 <b>@BotFather</b> → <Code>/newbot</Code> → 봇 이름 → 사용자 이름(
          <Code>…bot</Code>으로 끝남). 받은 <Code>123456789:AA…</Code>가 <b>봇 토큰</b>입니다.
        </li>
        <li>
          받을 곳에 봇을 들입니다.
          <ul className="mt-nemo-1 list-disc pl-5">
            <li>
              나 혼자: 봇과의 대화를 열고 <b>시작</b>(/start)
            </li>
            <li>그룹: 봇을 초대하고 그룹에 아무 메시지나 하나 쓰기</li>
            <li>채널: 봇을 채널 관리자로 추가(글 쓰기 권한)</li>
          </ul>
        </li>
        <li>
          <b>채팅 ID</b>: 브라우저로 <Code>https://api.telegram.org/bot봇토큰/getUpdates</Code> 를
          열고 <Code>{'"chat":{"id":…}'}</Code>의 숫자를 봅니다. 나 혼자는 양수, 그룹은 음수, 채널은{' '}
          <Code>-100</Code>으로 시작합니다. 비어 있으면 2번의 메시지를 다시 보내고 새로고침.
        </li>
        <li>
          위 칸에 봇 토큰·채팅 ID 를 넣고 <b>저장</b> → <b>지금 시험 발송</b>.
        </li>
      </Steps>
      <p className="text-text-dimmed">
        봇 토큰이 새어 나갔으면 @BotFather 에서 <Code>/revoke</Code>로 새 토큰을 받아 다시
        저장하세요.
      </p>
    </>
  );
}
