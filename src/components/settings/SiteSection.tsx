'use client';

import {Alert, Button, SettingsRow, TextInput, toast} from '@nemo0824/ui';
import {useRouter} from 'next/navigation';

import {ACTION_FAILED, useActionForm} from '@/components/common/useActionForm';
import {updateSiteAction} from '@/server/actions';

export interface SiteInfo {
  name: string;
  domain: string;
  defaultDestination: string;
}

/** 사이트 이름 · 수집을 받을 도메인 · 기본 목적지 */
export function SiteSection({site}: {site: SiteInfo}) {
  const router = useRouter();
  const defaultValues: SiteInfo = {
    name: site.name,
    domain: site.domain,
    defaultDestination: site.defaultDestination,
  };
  const {form, onSubmit, error, pending} = useActionForm({
    defaultValues,
    action: (values: SiteInfo) => updateSiteAction(values),
    onSuccess: () => {
      toast.success('사이트 정보를 저장했습니다.');
      router.refresh();
    },
    failMessage: ACTION_FAILED,
  });

  return (
    <form onSubmit={onSubmit} className="flex flex-col">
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
          defaultValue={defaultValues.name}
          {...form.register('name')}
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
          defaultValue={defaultValues.domain}
          {...form.register('domain')}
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
          defaultValue={defaultValues.defaultDestination}
          {...form.register('defaultDestination')}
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
