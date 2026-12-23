'use client';

import {ActionIcon, Button, TextInput, toast} from '@nemo0824/ui';
import {Trash2Icon} from 'lucide-react';
import {useRouter} from 'next/navigation';

import {ACTION_FAILED, runAction, useActionForm} from '@/components/common/useActionForm';
import {addChartNoteAction, removeChartNoteAction} from '@/server/actions';

/**
 * 그래프 메모: 날짜 + 한 줄 (예: 12/17 "릴스 게시"). 위 차트에 세로 점선으로 보인다.
 * today 는 서버가 넘긴 한국 날짜(브라우저 시간대와 무관하게)
 */
export function ChartNotes({
  campaignId,
  notes,
  today,
  canEdit,
}: {
  campaignId: string;
  notes: Array<{id: string; day: string; text: string}>;
  today: string;
  /** false(보기 팀원)면 목록만 — 추가·지우기를 숨긴다 */
  canEdit: boolean;
}) {
  const router = useRouter();
  const {form, onSubmit, error, pending} = useActionForm({
    defaultValues: {day: today, text: ''},
    action: (note: {day: string; text: string}) => addChartNoteAction({campaignId, ...note}),
    onSuccess: ({form: added}) => {
      // 날짜는 남긴다 (같은 날 메모를 이어서 적기 쉽게)
      added.setValue('text', '');
      router.refresh();
    },
    failMessage: ACTION_FAILED,
  });

  const remove = async (noteId: string) => {
    const result = await runAction(() => removeChartNoteAction({noteId}), ACTION_FAILED);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    router.refresh();
  };

  return (
    <div className="gap-nemo-4 flex flex-col">
      {notes.length === 0 ? (
        <p className="text-body-sm text-text-dimmed">
          {canEdit
            ? '게시한 날 같은 일을 적어 두면 위 차트에 점선으로 표시됩니다.'
            : '아직 메모가 없습니다.'}
        </p>
      ) : (
        <ul className="divide-border-default border-border-default divide-y rounded-md border">
          {[...notes].reverse().map((note) => (
            <li
              key={note.id}
              className="gap-nemo-3 px-nemo-4 py-nemo-2 flex items-center justify-between"
            >
              <span className="gap-nemo-3 flex min-w-0 items-baseline">
                <span className="text-label-xs text-text-dimmed shrink-0 tabular-nums">
                  {note.day}
                </span>
                <span className="text-label-md truncate">{note.text}</span>
              </span>
              {canEdit ? (
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  size="sm"
                  aria-label={`${note.day} ${note.text} 메모 지우기`}
                  onClick={() => remove(note.id)}
                >
                  <Trash2Icon />
                </ActionIcon>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {canEdit ? (
        <form
          onSubmit={onSubmit}
          className="gap-nemo-3 grid items-end sm:grid-cols-[auto_minmax(0,1fr)_auto]"
        >
          <TextInput
            label="날짜"
            type="date"
            required
            max={today}
            defaultValue={today}
            {...form.register('day')}
          />
          <TextInput
            label="그래프 메모"
            placeholder="릴스 게시"
            required
            maxLength={60}
            {...form.register('text')}
          />
          <Button type="submit" variant="light" loading={pending}>
            추가
          </Button>
        </form>
      ) : null}
      {error ? (
        <p role="alert" className="text-body-sm text-text-accent-default">
          {error}
        </p>
      ) : null}
    </div>
  );
}
