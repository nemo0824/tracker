'use client';

import {useState} from 'react';
import {useWatch} from 'react-hook-form';

import {Button, Textarea, toast} from '@nemo0824/ui';

import {useActionForm} from '@/components/common/useActionForm';
import {updateCampaignNoteAction} from '@/server/actions';

/** 캠페인 메모 (예: "12/17 인스타 릴스 게시") */
export function NoteEditor({campaignId, initialNote}: {campaignId: string; initialNote: string}) {
  const [saved, setSaved] = useState(initialNote);
  const {form, onSubmit, error, pending} = useActionForm({
    defaultValues: {note: initialNote},
    action: ({note}: {note: string}) => updateCampaignNoteAction({campaignId, note}),
    onSuccess: ({values}) => {
      setSaved(values.note);
      toast.success('메모를 저장했습니다.');
    },
  });
  const note = useWatch({control: form.control, name: 'note'});

  return (
    <form onSubmit={onSubmit} className="gap-nemo-3 flex flex-col">
      <Textarea
        label="메모"
        placeholder="게시 날짜, 바꾼 내용 등을 적어 두세요."
        maxLength={500}
        autosize
        minRows={3}
        error={error}
        defaultValue={initialNote}
        {...form.register('note')}
      />
      <div className="flex justify-end">
        <Button type="submit" size="sm" variant="light" loading={pending} disabled={note === saved}>
          메모 저장
        </Button>
      </div>
    </form>
  );
}
