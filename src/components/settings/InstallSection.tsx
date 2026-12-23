import {Alert, Code, SettingsRow} from '@nemo0824/ui';

import {formatKstDateTime, formatNumber} from '@/lib/format';

import {CopyField} from './CopyField';

export interface InstallState {
  /** 마지막 수집 시각(ISO), 한 번도 없으면 null */
  lastReceivedAt: string | null;
  visits24h: number;
}

/** 설치 확인: 마지막으로 수집을 받은 때. 받은 적 없으면 무엇을 확인할지 알려 준다 */
function InstallStatusAlert({install, domain}: {install: InstallState; domain: string}) {
  if (!domain) {
    return (
      <Alert color="warning">
        먼저 위의 &lsquo;도메인&rsquo;을 저장하세요. 등록한 도메인에서 온 수집만 받습니다.
      </Alert>
    );
  }
  if (!install.lastReceivedAt) {
    return (
      <Alert color="information">
        아직 받은 수집이 없습니다. 설치 코드를 {domain} 페이지에 붙이고 한 번 열어 보세요.
      </Alert>
    );
  }
  return (
    <Alert color="success">
      설치됨 · 마지막 수신 {formatKstDateTime(new Date(install.lastReceivedAt))} · 최근 24시간 방문{' '}
      {formatNumber(install.visits24h)}
    </Alert>
  );
}

/** 키는 보기·복사만. 발급·재발급은 슈퍼어드민이 관리자 화면에서 한다 */
export function InstallSection({
  apiKey,
  baseUrl,
  domain,
  install,
}: {
  apiKey: string;
  baseUrl: string;
  domain: string;
  install: InstallState;
}) {
  const key = apiKey;
  // SDK 는 이 서버가 직접 내려준다 (public/sdk.js). 서버와 SDK 버전이 항상 같이 움직인다
  const snippet = `<script src="${baseUrl}/sdk.js" data-api-key="${key}" data-endpoint="${baseUrl}/api/collect" defer></script>`;
  const trackExample = `TrackerSdk.tracker.track('문의');`;

  return (
    <div className="gap-nemo-4 flex flex-col">
      <InstallStatusAlert install={install} domain={domain} />
      <SettingsRow
        label="API 키"
        description="SDK 가 수집 요청에 담아 보내는 키. 새로 발급은 관리자에게 요청하세요."
      >
        <div className="gap-nemo-2 flex items-center">
          <Code className="flex-1 truncate">{key}</Code>
          <CopyField value={key} label="API 키 복사" />
        </div>
      </SettingsRow>
      <div className="gap-nemo-2 flex flex-col">
        <div className="flex items-center justify-between">
          <span className="text-label-md">설치 코드</span>
          <CopyField value={snippet} label="설치 코드 복사" />
        </div>
        <Code block className="text-label-xs break-all whitespace-pre-wrap">
          {snippet}
        </Code>
        <p className="text-label-xs text-text-dimmed">사이트의 &lt;head&gt; 안에 붙이세요.</p>
      </div>
      <div className="gap-nemo-2 flex flex-col">
        <span className="text-label-md">전환 보내기</span>
        <Code block className="text-label-xs">
          {trackExample}
        </Code>
        <p className="text-label-xs text-text-dimmed">
          문의 버튼을 눌렀을 때처럼 전환 순간에 부르세요. 이름을 아래 &lsquo;전환&rsquo;에 등록해야
          전환으로 셉니다.
        </p>
      </div>
    </div>
  );
}
