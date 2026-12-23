'use client';

import {SettingsBlock} from '@nemo0824/ui';

import {ConversionSection} from './ConversionSection';
import {InstallSection} from './InstallSection';
import {PresetSection} from './PresetSection';
import {ReportSection} from './ReportSection';
import {SiteSection} from './SiteSection';
import {TeamSection} from './TeamSection';

import type {InstallState} from './InstallSection';
import type {Preset} from './PresetSection';
import type {MailOption, ReportState} from './ReportSection';
import type {SiteInfo} from './SiteSection';
import type {TeamState} from './TeamSection';
import type {ReportFrequency} from '@/server/report/period';

export interface SiteSettingsProps {
  site: SiteInfo & {apiKey: string; conversionEvents: string[]};
  presets: Preset[];
  install: InstallState;
  /** 정기 리포트 받을 곳. 없으면 null */
  report: ReportState | null;
  /** 정기 리포트 주기 (받을 곳을 아직 안 정했어도 미리 고를 수 있다) */
  reportFrequency: ReportFrequency;
  mail: MailOption;
  baseUrl: string;
  team: TeamState;
}

/** 설정 화면의 구역 배치. 구역마다 파일이 따로 있다 */
export function SiteSettings({
  site,
  presets,
  install,
  report,
  reportFrequency,
  mail,
  baseUrl,
  team,
}: SiteSettingsProps) {
  return (
    <SettingsBlock
      title="설정"
      description="사이트 정보, 링크를 만들 때 고르는 채널, SDK 설치와 전환, 정기 리포트, 팀"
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
        {
          id: 'team',
          title: '팀',
          description:
            '회사 구글 계정으로 로그인한 동료가 같은 숫자를 봅니다. 주인이 역할을 정합니다.',
          content: <TeamSection team={team} />,
        },
      ]}
    />
  );
}
