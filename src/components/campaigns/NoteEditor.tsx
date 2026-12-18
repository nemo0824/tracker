'use client';

import {useState} from 'react';

import {Button, Textarea, toast} from '@nemo0824/ui';

import {updateCampaignNoteAction} from '@/server/actions';

/** 캠페인 메모 (예: "12/17 인스타 릴스 게시") */
export function NoteEditor({campaignId, initialNote}: {campaignId: string; initialNote: string}) {
  const [note, setNote] = useState(initialNote);
  const [saved, setSaved] = useState(initialNote);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  const save = async () => {
    setPending(true);
    setError(undefined);
    try {
      const result = await updateCampaignNoteAction({campaignId, note});
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSaved(note);
      toast.success('메모를 저장했습니다.');
    } catch {
      setError('저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="gap-nemo-3 flex flex-col">
      <Textarea
        label="메모"
        placeholder="게시 날짜, 바꾼 내용 등을 적어 두세요."
        maxLength={500}
        autosize
        minRows={3}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        error={error}
      />
      <div className="flex justify-end">
        <Button
          size="sm"
          variant="light"
          onClick={save}
          loading={pending}
          disabled={note === saved}
        >
          메모 저장
        </Button>
      </div>
    </div>
  );
}
