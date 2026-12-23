'use client';

import {ActionIcon, Button, modals, TextInput, toast} from '@nemo0824/ui';
import {Trash2Icon} from 'lucide-react';
import {useRouter} from 'next/navigation';

import {ACTION_FAILED, useActionForm} from '@/components/common/useActionForm';
import {addPresetAction, removePresetAction} from '@/server/actions';

export interface Preset {
  id: string;
  label: string;
  source: string;
  medium: string;
}

type PresetDraft = Omit<Preset, 'id'>;

/** 채널(UTM 프리셋) 목록과 추가·지우기 */
export function PresetSection({presets}: {presets: Preset[]}) {
  const router = useRouter();
  const {form, onSubmit, error, pending} = useActionForm({
    defaultValues: {label: '', source: '', medium: ''},
    action: (draft: PresetDraft) => addPresetAction(draft),
    onSuccess: ({form: added}) => {
      added.reset();
      router.refresh();
    },
    failMessage: ACTION_FAILED,
  });

  const remove = (preset: Preset) =>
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
      onError: () => toast.error(ACTION_FAILED),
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
      <form
        onSubmit={onSubmit}
        className="gap-nemo-3 grid items-end sm:grid-cols-[1fr_1fr_1fr_auto]"
      >
        <TextInput label="채널 이름" placeholder="틱톡" required {...form.register('label')} />
        <TextInput label="utm_source" placeholder="tiktok" required {...form.register('source')} />
        <TextInput label="utm_medium" placeholder="social" required {...form.register('medium')} />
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
