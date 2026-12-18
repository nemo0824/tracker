import {SiteSettings} from '@/components/settings/SiteSettings';
import {getDb} from '@/db';
import {getInstallStatus} from '@/server/funnel';
import {describeSetting, parseStoredSetting} from '@/server/report/channels';
import {deliverableAddress, mailConfigured} from '@/server/report/mail';
import {isReportFrequency} from '@/server/report/period';
import {requireSite} from '@/server/session';
import {listPresets} from '@/server/sites';
import {getPublicBaseUrl} from '@/server/urls';

export const metadata = {title: '설정'};

export default async function SettingsPage() {
  const {user, site} = await requireSite();
  const mailAddress = deliverableAddress(user.email);
  const reportSetting = parseStoredSetting(site.reportChannel, site.reportConfig);
  const [presets, baseUrl, install] = await Promise.all([
    listPresets(getDb(), site.id),
    getPublicBaseUrl(),
    getInstallStatus(getDb(), site.id, new Date()),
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
    />
  );
}
