'use client';

import {useState} from 'react';

import {ActionIcon, Button, TextInput, toast} from '@nemo0824/ui';
import {Trash2Icon} from 'lucide-react';
import {useRouter} from 'next/navigation';

import {addChartNoteAction, removeChartNoteAction} from '@/server/actions';

const failMessage = '처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';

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
  const [day, setDay] = useState(today);
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  const add = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    try {
      const result = await addChartNoteAction({campaignId, day, text});
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setText('');
      router.refresh();
    } catch {
      setError(failMessage);
    } finally {
      setPending(false);
    }
  };

  const remove = async (noteId: string) => {
    try {
      const result = await removeChartNoteAction({noteId});
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      router.refresh();
    } catch {
      toast.error(failMessage);
    }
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
          onSubmit={add}
          className="gap-nemo-3 grid items-end sm:grid-cols-[auto_minmax(0,1fr)_auto]"
        >
          <TextInput
            label="날짜"
            type="date"
            required
            max={today}
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
          <TextInput
            label="그래프 메모"
            placeholder="릴스 게시"
            required
            maxLength={60}
            value={text}
            onChange={(e) => setText(e.target.value)}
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
