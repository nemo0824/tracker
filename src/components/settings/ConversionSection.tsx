'use client';

import {useState} from 'react';

import {ActionIcon, Button, TextInput} from '@nemo0824/ui';
import {Trash2Icon} from 'lucide-react';
import {useRouter} from 'next/navigation';

import {ACTION_FAILED, runAction, useActionForm} from '@/components/common/useActionForm';
import {setConversionEventsAction} from '@/server/actions';

/** 전환으로 셀 이벤트 이름. 추가·삭제할 때마다 목록 전체를 저장한다 */
export function ConversionSection({names}: {names: string[]}) {
  const router = useRouter();
  const [removing, setRemoving] = useState(false);
  const {form, onSubmit, error, pending} = useActionForm({
    defaultValues: {name: ''},
    action: async (draft: {name: string}) => {
      const name = draft.name.trim();
      if (names.includes(name)) return {ok: false as const, error: '이미 있는 이름입니다.'};
      return setConversionEventsAction({names: [...names, name]});
    },
    onSuccess: ({form: added}) => {
      added.reset();
      router.refresh();
    },
    failMessage: ACTION_FAILED,
  });
  const busy = pending || removing;

  const remove = async (name: string) => {
    setRemoving(true);
    form.clearErrors('root');
    const result = await runAction(
      () => setConversionEventsAction({names: names.filter((n) => n !== name)}),
      ACTION_FAILED
    );
    setRemoving(false);
    if (!result.ok) {
      form.setError('root', {message: result.error});
      return;
    }
    router.refresh();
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
                disabled={busy}
                onClick={() => remove(name)}
              >
                <Trash2Icon />
              </ActionIcon>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={onSubmit} className="gap-nemo-3 grid items-end sm:grid-cols-[1fr_auto]">
        <TextInput
          label="이벤트 이름"
          description="사이트 코드의 tracker.track('문의') 이름과 글자까지 같아야 합니다."
          placeholder="문의"
          maxLength={100}
          // 빈 칸이면 아무 일도 하지 않는다
          {...form.register('name', {validate: (value) => value.trim() !== ''})}
        />
        <Button type="submit" variant="light" loading={busy}>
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
