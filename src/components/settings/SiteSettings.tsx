'use client';

import {useState} from 'react';

import {
  ActionIcon,
  Alert,
  Button,
  Code,
  CopyButton,
  modals,
  SettingsBlock,
  SettingsRow,
  TextInput,
  toast,
} from '@nemo0824/ui';
import {CheckIcon, CopyIcon, Trash2Icon} from 'lucide-react';
import {useRouter} from 'next/navigation';

import {formatKstDateTime, formatNumber} from '@/lib/format';
import {
  addPresetAction,
  removePresetAction,
  setConversionEventsAction,
  updateSiteAction,
} from '@/server/actions';

import {ReportSection} from './ReportSection';

import type {MailOption, ReportState} from './ReportSection';
import type {ReportFrequency} from '@/server/report/period';

export interface SiteSettingsProps {
  site: {
    name: string;
    domain: string;
    defaultDestination: string;
    apiKey: string;
    conversionEvents: string[];
  };
  presets: Array<{id: string; label: string; source: string; medium: string}>;
  /** 마지막 수집 시각(ISO), 한 번도 없으면 null */
  install: {lastReceivedAt: string | null; visits24h: number};
  /** 정기 리포트 받을 곳. 없으면 null */
  report: ReportState | null;
  /** 정기 리포트 주기 (받을 곳을 아직 안 정했어도 미리 고를 수 있다) */
  reportFrequency: ReportFrequency;
  mail: MailOption;
  baseUrl: string;
}

const failMessage = '처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';

function SiteSection({site}: {site: SiteSettingsProps['site']}) {
  const router = useRouter();
  const [values, setValues] = useState({
    name: site.name,
    domain: site.domain,
    defaultDestination: site.defaultDestination,
  });
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    try {
      const result = await updateSiteAction(values);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success('사이트 정보를 저장했습니다.');
      router.refresh();
    } catch {
      setError(failMessage);
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={save} className="flex flex-col">
      {error ? (
        <Alert color="accent" role="alert" className="mb-nemo-4">
          {error}
        </Alert>
      ) : null}
      <SettingsRow label="사이트 이름" htmlFor="site-name">
        <TextInput
          id="site-name"
          required
          maxLength={60}
          value={values.name}
          onChange={(e) => setValues((v) => ({...v, name: e.target.value}))}
        />
      </SettingsRow>
      <SettingsRow
        label="도메인"
        description="SDK 수집을 받을 사이트 주소. 다른 곳에서 보낸 수집 요청은 거절합니다."
        htmlFor="site-domain"
      >
        <TextInput
          id="site-domain"
          placeholder="example.com"
          value={values.domain}
          onChange={(e) => setValues((v) => ({...v, domain: e.target.value}))}
        />
      </SettingsRow>
      <SettingsRow
        label="기본 목적지"
        description="새 캠페인을 만들 때 목적지 칸에 미리 채워집니다."
        htmlFor="site-destination"
      >
        <TextInput
          id="site-destination"
          type="url"
          placeholder="https://"
          value={values.defaultDestination}
          onChange={(e) => setValues((v) => ({...v, defaultDestination: e.target.value}))}
        />
      </SettingsRow>
      <div className="pt-nemo-4 flex justify-end">
        <Button type="submit" loading={pending}>
          저장
        </Button>
      </div>
    </form>
  );
}

function PresetSection({presets}: {presets: SiteSettingsProps['presets']}) {
  const router = useRouter();
  const [draft, setDraft] = useState({label: '', source: '', medium: ''});
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  const add = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    try {
      const result = await addPresetAction(draft);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setDraft({label: '', source: '', medium: ''});
      router.refresh();
    } catch {
      setError(failMessage);
    } finally {
      setPending(false);
    }
  };

  const remove = (preset: SiteSettingsProps['presets'][number]) =>
    modals.confirm({
      title: `'${preset.label}' 채널을 지울까요?`,
      description: '이미 만든 링크는 그대로 남습니다. 새 캠페인의 채널 목록에서만 빠집니다.',
      variant: 'destructive',
      confirmLabel: '지우기',
      onConfirm: async () => {
        const result = await removePresetAction({presetId: preset.id});
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        router.refresh();
      },
      onError: () => toast.error(failMessage),
    });

  return (
    <div className="gap-nemo-4 flex flex-col">
      {presets.length === 0 ? (
        <p className="text-body-sm text-text-dimmed">채널이 없습니다. 아래에서 추가하세요.</p>
      ) : (
        <ul className="divide-border-default border-border-default divide-y rounded-md border">
          {presets.map((preset) => (
            <li
              key={preset.id}
              className="gap-nemo-3 px-nemo-4 py-nemo-3 flex items-center justify-between"
            >
              <div className="flex flex-col">
                <span className="text-label-md">{preset.label}</span>
                <span className="text-label-xs text-text-dimmed font-mono">
                  utm_source={preset.source} · utm_medium={preset.medium}
                </span>
              </div>
              <ActionIcon
                variant="subtle"
                color="gray"
                size="sm"
                aria-label={`${preset.label} 채널 지우기`}
                onClick={() => remove(preset)}
              >
                <Trash2Icon />
              </ActionIcon>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="gap-nemo-3 grid items-end sm:grid-cols-[1fr_1fr_1fr_auto]">
        <TextInput
          label="채널 이름"
          placeholder="틱톡"
          required
          value={draft.label}
          onChange={(e) => setDraft((d) => ({...d, label: e.target.value}))}
        />
        <TextInput
          label="utm_source"
          placeholder="tiktok"
          required
          value={draft.source}
          onChange={(e) => setDraft((d) => ({...d, source: e.target.value}))}
        />
        <TextInput
          label="utm_medium"
          placeholder="social"
          required
          value={draft.medium}
          onChange={(e) => setDraft((d) => ({...d, medium: e.target.value}))}
        />
        <Button type="submit" variant="light" loading={pending}>
          추가
        </Button>
      </form>
      {error ? (
        <p role="alert" className="text-body-sm text-text-accent-default">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function CopyField({value, label}: {value: string; label: string}) {
  return (
    <CopyButton value={value}>
      {({copied, copy}) => (
        <Button
          variant="default"
          size="sm"
          leftSection={copied ? <CheckIcon /> : <CopyIcon />}
          onClick={copy}
          aria-label={label}
        >
          {copied ? '복사했습니다' : '복사'}
        </Button>
      )}
    </CopyButton>
  );
}

/** 전환으로 셀 이벤트 이름. 추가·삭제할 때마다 목록 전체를 저장한다 */
function ConversionSection({names}: {names: string[]}) {
  const router = useRouter();
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  const save = async (next: string[]) => {
    setPending(true);
    setError(undefined);
    try {
      const result = await setConversionEventsAction({names: next});
      if (!result.ok) {
        setError(result.error);
        return false;
      }
      router.refresh();
      return true;
    } catch {
      setError(failMessage);
      return false;
    } finally {
      setPending(false);
    }
  };

  const add = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = draft.trim();
    if (!name) return;
    if (names.includes(name)) {
      setError('이미 있는 이름입니다.');
      return;
    }
    if (await save([...names, name])) setDraft('');
  };

  return (
    <div className="gap-nemo-4 flex flex-col">
      {names.length === 0 ? (
        <p className="text-body-sm text-text-dimmed">
          아직 없습니다. 지정하기 전에는 전환이 0으로 보입니다.
        </p>
      ) : (
        <ul className="gap-nemo-2 flex flex-wrap" aria-label="전환 이벤트">
          {names.map((name) => (
            <li
              key={name}
              className="gap-nemo-1 border-border-default py-nemo-1 pr-nemo-1 pl-nemo-3 flex items-center rounded-md border"
            >
              <span className="text-label-md">{name}</span>
              <ActionIcon
                variant="subtle"
                color="gray"
                size="sm"
                aria-label={`${name} 전환에서 빼기`}
                disabled={pending}
                onClick={() => save(names.filter((n) => n !== name))}
              >
                <Trash2Icon />
              </ActionIcon>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="gap-nemo-3 grid items-end sm:grid-cols-[1fr_auto]">
        <TextInput
          label="이벤트 이름"
          description="사이트 코드의 tracker.track('문의') 이름과 글자까지 같아야 합니다."
          placeholder="문의"
          maxLength={100}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <Button type="submit" variant="light" loading={pending}>
          추가
        </Button>
      </form>
      {error ? (
        <p role="alert" className="text-body-sm text-text-accent-default">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** 설치 확인: 마지막으로 수집을 받은 때. 받은 적 없으면 무엇을 확인할지 알려 준다 */
function InstallStatusAlert({
  install,
  domain,
}: {
  install: SiteSettingsProps['install'];
  domain: string;
}) {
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
function InstallSection({
  apiKey,
  baseUrl,
  domain,
  install,
}: {
  apiKey: string;
  baseUrl: string;
  domain: string;
  install: SiteSettingsProps['install'];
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

/** 설정: 사이트 정보 · 채널(UTM 프리셋) · SDK 설치 */
export function SiteSettings({
  site,
  presets,
  install,
  report,
  reportFrequency,
  mail,
  baseUrl,
}: SiteSettingsProps) {
  return (
    <SettingsBlock
      title="설정"
      description="사이트 정보, 링크를 만들 때 고르는 채널, SDK 설치와 전환, 정기 리포트"
      sections={[
        {id: 'site', title: '사이트', content: <SiteSection site={site} />},
        {
          id: 'presets',
          title: '채널',
          description: '캠페인을 만들 때 체크하는 채널과 그 UTM 값',
          content: <PresetSection presets={presets} />,
        },
        {
          id: 'install',
          title: 'SDK 설치',
          description: '사이트에 붙이면 짧은 링크 클릭 → 방문 → 전환이 이어집니다.',
          content: (
            <InstallSection
              apiKey={site.apiKey}
              baseUrl={baseUrl}
              domain={site.domain}
              install={install}
            />
          ),
        },
        {
          id: 'conversions',
          title: '전환',
          description:
            '이 이름의 이벤트가 있었던 방문을 "전환"으로 셉니다. 바꾸면 지난 숫자도 다시 계산됩니다.',
          content: <ConversionSection names={site.conversionEvents} />,
        },
        {
          id: 'report',
          title: '정기 리포트',
          description: '고른 주기마다 숫자 요약을 Slack · 텔레그램 · 메일로 받습니다.',
          content: <ReportSection report={report} frequency={reportFrequency} mail={mail} />,
        },
      ]}
    />
  );
}
