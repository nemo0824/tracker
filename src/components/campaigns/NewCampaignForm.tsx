'use client';

import {useId, useState} from 'react';

import {
  Alert,
  Anchor,
  Button,
  Card,
  CardContent,
  Checkbox,
  Label,
  Textarea,
  TextInput,
  toast,
} from '@nemo0824/ui';
import Link from 'next/link';
import {useRouter} from 'next/navigation';

import {createCampaignAction} from '@/server/actions';

export interface PresetOption {
  id: string;
  label: string;
  source: string;
  medium: string;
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
  const ids = useId();
  const [name, setName] = useState('');
  const [destination, setDestination] = useState(defaultDestination);
  const [note, setNote] = useState('');
  const [selected, setSelected] = useState<string[]>(presets.map((p) => p.id));
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  const toggle = (id: string, checked: boolean) =>
    setSelected((prev) => (checked ? [...prev, id] : prev.filter((x) => x !== id)));

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(undefined);
    setPending(true);
    try {
      const result = await createCampaignAction({name, destination, presetIds: selected, note});
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(`링크 ${selected.length}개를 만들었습니다.`);
      router.push(`/campaigns/${result.data.campaignId}`);
    } catch {
      setError('저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
    } finally {
      setPending(false);
    }
  };

  return (
    <Card className="max-w-2xl">
      <CardContent>
        <form onSubmit={handleSubmit} noValidate className="gap-nemo-6 flex flex-col">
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
            value={name}
            onChange={(e) => setName(e.target.value)}
          />

          <TextInput
            label="목적지 주소"
            description="링크를 누르면 이 주소로 갑니다. 나중에 링크마다 바꿀 수 있고, 바꿔도 짧은 주소·QR 은 그대로입니다."
            required
            type="url"
            inputMode="url"
            placeholder="https://"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
          />

          <fieldset className="gap-nemo-3 flex flex-col">
            <legend className="text-label-md mb-nemo-2">채널</legend>
            {presets.length === 0 ? (
              <p className="text-body-sm text-text-dimmed">
                채널이 없습니다.{' '}
                <Anchor asChild underline="always">
                  <Link href="/settings">설정에서 채널을 추가</Link>
                </Anchor>
                해 주세요.
              </p>
            ) : (
              <ul className="gap-nemo-2 grid sm:grid-cols-2">
                {presets.map((preset) => {
                  const id = `${ids}-${preset.id}`;
                  return (
                    <li
                      key={preset.id}
                      className="border-border-default gap-nemo-3 px-nemo-4 py-nemo-3 flex items-center rounded-md border"
                    >
                      <Checkbox
                        id={id}
                        checked={selected.includes(preset.id)}
                        onCheckedChange={(checked) => toggle(preset.id, checked === true)}
                      />
                      <Label
                        htmlFor={id}
                        className="flex flex-1 cursor-pointer flex-col items-start gap-0"
                      >
                        <span className="text-label-md">{preset.label}</span>
                        <span className="text-label-xs text-text-dimmed font-mono">
                          {preset.source} / {preset.medium}
                        </span>
                      </Label>
                    </li>
                  );
                })}
              </ul>
            )}
          </fieldset>

          <Textarea
            label="메모 (선택)"
            maxLength={500}
            autosize
            minRows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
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
