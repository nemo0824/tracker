'use client';

import {useState} from 'react';

import {Alert, Button, modals, TextInput, toast} from '@nemo0824/ui';
import {ArchiveIcon, ArchiveRestoreIcon, PencilIcon, PlusIcon} from 'lucide-react';
import {useRouter} from 'next/navigation';

import {
  addCampaignChannelsAction,
  renameCampaignAction,
  setCampaignArchivedAction,
} from '@/server/actions';

import {ChannelPicker, type PresetOption} from './ChannelPicker';

const SAVE_FAILED = '저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.';

function RenameForm({
  campaignId,
  initialName,
  onDone,
}: {
  campaignId: string;
  initialName: string;
  onDone: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    try {
      const result = await renameCampaignAction({campaignId, name});
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success('이름을 바꿨습니다.');
      onDone();
      router.refresh();
    } catch {
      setError(SAVE_FAILED);
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} className="gap-nemo-4 flex flex-col">
      <TextInput
        label="캠페인 이름"
        description="화면에 보이는 이름만 바뀝니다. 이미 뿌린 링크의 utm_campaign 값은 그대로라 집계가 갈라지지 않습니다."
        required
        maxLength={100}
        value={name}
        onChange={(e) => setName(e.target.value)}
        error={error}
        data-autofocus
      />
      <div className="gap-nemo-3 flex justify-end">
        <Button type="button" variant="default" onClick={onDone}>
          취소
        </Button>
        <Button type="submit" loading={pending}>
          저장
        </Button>
      </div>
    </form>
  );
}

function AddChannelsForm({
  campaignId,
  presets,
  existingIds,
  defaultDestination,
  onDone,
}: {
  campaignId: string;
  presets: PresetOption[];
  existingIds: string[];
  defaultDestination: string;
  onDone: () => void;
}) {
  const router = useRouter();
  const [destination, setDestination] = useState(defaultDestination);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);

  const toggle = (id: string, checked: boolean) =>
    setSelected((prev) => (checked ? [...prev, id] : prev.filter((x) => x !== id)));

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPending(true);
    setError(undefined);
    try {
      const result = await addCampaignChannelsAction({
        campaignId,
        presetIds: selected,
        destination,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(`링크 ${result.data.added}개를 추가했습니다.`);
      onDone();
      router.refresh();
    } catch {
      setError(SAVE_FAILED);
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="gap-nemo-4 flex flex-col">
      {error ? (
        <Alert color="accent" role="alert">
          {error}
        </Alert>
      ) : null}
      <ChannelPicker
        presets={presets}
        selected={selected}
        onToggle={toggle}
        disabledIds={existingIds}
      />
      <TextInput
        label="목적지 주소"
        description="새 링크가 갈 주소. 기존 링크의 목적지로 채워 두었습니다."
        required
        type="url"
        inputMode="url"
        value={destination}
        onChange={(e) => setDestination(e.target.value)}
      />
      <div className="gap-nemo-3 flex justify-end">
        <Button type="button" variant="default" onClick={onDone}>
          취소
        </Button>
        <Button type="submit" loading={pending} disabled={selected.length === 0}>
          링크 {selected.length}개 추가
        </Button>
      </div>
    </form>
  );
}

/** 캠페인 상세 머리의 수정 버튼들: 이름 바꾸기 · 채널 추가 · 보관/복원 (편집 이상만 보인다) */
export function CampaignActions({
  campaignId,
  name,
  archived,
  presets,
  existingPresetIds,
  defaultDestination,
}: {
  campaignId: string;
  name: string;
  archived: boolean;
  presets: PresetOption[];
  /** 이 캠페인에 이미 링크가 있는 채널 */
  existingPresetIds: string[];
  defaultDestination: string;
}) {
  const router = useRouter();

  const openRename = () => {
    const id = modals.open({
      title: '캠페인 이름 바꾸기',
      children: (
        <RenameForm campaignId={campaignId} initialName={name} onDone={() => modals.close(id)} />
      ),
    });
  };

  const openAddChannels = () => {
    const id = modals.open({
      title: '채널 추가',
      size: 'lg',
      children: (
        <AddChannelsForm
          campaignId={campaignId}
          presets={presets}
          existingIds={existingPresetIds}
          defaultDestination={defaultDestination}
          onDone={() => modals.close(id)}
        />
      ),
    });
  };

  const toggleArchive = () =>
    modals.confirm({
      title: archived ? '캠페인을 다시 꺼낼까요?' : '캠페인을 보관할까요?',
      description: archived
        ? '캠페인 목록에 다시 보입니다.'
        : '목록에서 숨기고 보관함으로 옮깁니다. 지우지 않으므로 이미 뿌린 링크는 계속 열리고 숫자도 그대로 쌓입니다.',
      confirmLabel: archived ? '꺼내기' : '보관',
      onConfirm: async () => {
        const result = await setCampaignArchivedAction({campaignId, archived: !archived});
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        toast.success(archived ? '캠페인을 꺼냈습니다.' : '캠페인을 보관했습니다.');
        router.refresh();
      },
      onError: () => toast.error('처리하지 못했습니다. 잠시 뒤 다시 시도해 주세요.'),
    });

  return (
    <>
      <Button variant="default" leftSection={<PencilIcon />} onClick={openRename}>
        이름 바꾸기
      </Button>
      <Button variant="default" leftSection={<PlusIcon />} onClick={openAddChannels}>
        채널 추가
      </Button>
      <Button
        variant="default"
        leftSection={archived ? <ArchiveRestoreIcon /> : <ArchiveIcon />}
        onClick={toggleArchive}
      >
        {archived ? '꺼내기' : '보관'}
      </Button>
    </>
  );
}
