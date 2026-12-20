import {SiteSettings} from '@/components/settings/SiteSettings';
import {getDb} from '@/db';
import {getInstallStatus} from '@/server/funnel';
import {describeSetting, parseStoredSetting} from '@/server/report/channels';
import {deliverableAddress, mailConfigured} from '@/server/report/mail';
import {isReportFrequency} from '@/server/report/period';
import {requirePageRole} from '@/server/session';
import {listPresets} from '@/server/sites';
import {googleHostedDomain, listTeam} from '@/server/team';
import {getPublicBaseUrl} from '@/server/urls';

export const metadata = {title: '설정'};

export default async function SettingsPage() {
  // 설정(API 키·리포트·채널·팀)은 사이트 주인만
  const {user, site} = await requirePageRole('owner');
  const mailAddress = deliverableAddress(user.email);
  const reportSetting = parseStoredSetting(site.reportChannel, site.reportConfig);
  const [presets, baseUrl, install, members, ownerDomain] = await Promise.all([
    listPresets(getDb(), site.id),
    getPublicBaseUrl(),
    getInstallStatus(getDb(), site.id, new Date()),
    listTeam(getDb(), site.id),
    googleHostedDomain(getDb(), user.id),
  ]);
  return (
    <SiteSettings
      site={{
        name: site.name,
        domain: site.domain ?? '',
        defaultDestination: site.defaultDestination ?? '',
        apiKey: site.apiKey,
        conversionEvents: site.conversionEvents,
      }}
      report={
        reportSetting
          ? {
              channel: reportSetting.channel,
              description: describeSetting(reportSetting, mailAddress),
              lastSentAt: site.reportLastSentAt?.toISOString() ?? null,
            }
          : null
      }
      reportFrequency={isReportFrequency(site.reportFrequency) ? site.reportFrequency : 'weekly'}
      mail={{available: mailConfigured(), address: mailAddress}}
      install={{
        lastReceivedAt: install.lastReceivedAt?.toISOString() ?? null,
        visits24h: install.visits24h,
      }}
      presets={presets.map((p) => ({id: p.id, label: p.label, source: p.source, medium: p.medium}))}
      baseUrl={baseUrl}
      team={{
        domain: site.teamDomain,
        ownerDomain,
        members: members.map((m) => ({
          userId: m.userId,
          name: m.name,
          email: m.email,
          role: m.role,
        })),
      }}
    />
  );
}
