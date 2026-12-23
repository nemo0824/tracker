'use client';

import {useWatch} from 'react-hook-form';

import {Alert, Button, Card, CardContent, Textarea, TextInput, toast} from '@nemo0824/ui';
import {useRouter} from 'next/navigation';

import {useActionForm} from '@/components/common/useActionForm';
import {createCampaignAction} from '@/server/actions';

import {ChannelPicker, type PresetOption} from './ChannelPicker';

interface NewCampaignValues {
  name: string;
  destination: string;
  presetIds: string[];
  note: string;
}

/** 이름 한 칸 + 목적지 + 채널 체크 → 채널마다 짧은 링크 */
export function NewCampaignForm({
  presets,
  defaultDestination,
}: {
  presets: PresetOption[];
  defaultDestination: string;
}) {
  const router = useRouter();
  const {form, onSubmit, error, pending} = useActionForm({
    defaultValues: {
      name: '',
      destination: defaultDestination,
      presetIds: presets.map((p) => p.id),
      note: '',
    },
    action: (values: NewCampaignValues) => createCampaignAction(values),
    onSuccess: ({result, values}) => {
      toast.success(`링크 ${values.presetIds.length}개를 만들었습니다.`);
      router.push(`/campaigns/${result.data.campaignId}`);
    },
  });
  const selected = useWatch({control: form.control, name: 'presetIds'});

  const toggle = (id: string, checked: boolean) =>
    form.setValue('presetIds', checked ? [...selected, id] : selected.filter((x) => x !== id));

  return (
    <Card className="max-w-2xl">
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="gap-nemo-6 flex flex-col">
          {error ? (
            <Alert color="accent" role="alert">
              {error}
            </Alert>
          ) : null}

          <TextInput
            label="캠페인 이름"
            description="홍보물 이름. utm_campaign 값으로도 쓰입니다. 예: 1편 출석 체크 영상"
            required
            maxLength={100}
            {...form.register('name')}
          />

          <TextInput
            label="목적지 주소"
            description="링크를 누르면 이 주소로 갑니다. 나중에 링크마다 바꿀 수 있고, 바꿔도 짧은 주소·QR 은 그대로입니다."
            required
            type="url"
            inputMode="url"
            placeholder="https://"
            defaultValue={defaultDestination}
            {...form.register('destination')}
          />

          <ChannelPicker presets={presets} selected={selected} onToggle={toggle} />

          <Textarea
            label="메모 (선택)"
            maxLength={500}
            autosize
            minRows={2}
            {...form.register('note')}
          />

          <div className="gap-nemo-3 flex justify-end">
            <Button variant="default" type="button" onClick={() => router.back()}>
              취소
            </Button>
            <Button type="submit" loading={pending} disabled={selected.length === 0}>
              링크 {selected.length}개 만들기
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
