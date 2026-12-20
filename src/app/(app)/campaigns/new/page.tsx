import {PageHeader} from '@nemo0824/ui';

import {NewCampaignForm} from '@/components/campaigns/NewCampaignForm';
import {getDb} from '@/db';
import {requirePageRole} from '@/server/session';
import {listPresets} from '@/server/sites';

export const metadata = {title: '새 캠페인'};

export default async function NewCampaignPage() {
  // 보기 팀원은 캠페인을 만들 수 없다 → 목록으로
  const {site} = await requirePageRole('editor');
  const presets = await listPresets(getDb(), site.id);
  return (
    <>
      <PageHeader
        title="새 캠페인"
        description="채널을 고르면 채널마다 UTM 이 붙은 짧은 링크가 한 번에 만들어집니다."
      />
      <NewCampaignForm
        presets={presets.map((p) => ({
          id: p.id,
          label: p.label,
          source: p.source,
          medium: p.medium,
        }))}
        defaultDestination={site.defaultDestination ?? ''}
      />
    </>
  );
}
