/** @vitest-environment jsdom */
import {screen, within} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';

import {renderWithApp} from '@/test/render';

import {CampaignActions} from '../CampaignActions';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({useRouter: () => ({refresh, push: vi.fn()})}));
vi.mock('next/link', () => ({
  default: ({href, children}: {href: string; children: React.ReactNode}) => (
    <a href={href}>{children}</a>
  ),
}));

const actions = vi.hoisted(() => ({
  addCampaignChannelsAction: vi.fn(),
  renameCampaignAction: vi.fn(),
  setCampaignArchivedAction: vi.fn(),
}));
vi.mock('@/server/actions', () => actions);

const presets = [
  {id: 'p1', label: '유튜브', source: 'youtube', medium: 'video'},
  {id: 'p2', label: '카카오톡', source: 'kakao', medium: 'messenger'},
];

function renderActions(archived = false) {
  return renderWithApp(
    <CampaignActions
      campaignId="camp-1"
      name="12월 연말 이벤트"
      archived={archived}
      presets={presets}
      existingPresetIds={['p1']}
      defaultDestination="https://shop.test/event"
    />
  );
}

describe('CampaignActions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('이름 바꾸기: 지금 이름이 채워져 있고, 저장하면 새 이름을 서버에 보낸다', async () => {
    actions.renameCampaignAction.mockResolvedValue({ok: true});
    const {user} = renderActions();

    await user.click(screen.getByRole('button', {name: '이름 바꾸기'}));
    const dialog = await screen.findByRole('dialog');
    const input = within(dialog).getByLabelText(/캠페인 이름/);
    expect(input).toHaveValue('12월 연말 이벤트');

    await user.clear(input);
    await user.type(input, '신년 이벤트');
    await user.click(within(dialog).getByRole('button', {name: '저장'}));

    expect(actions.renameCampaignAction).toHaveBeenCalledWith({
      campaignId: 'camp-1',
      name: '신년 이벤트',
    });
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('이름 바꾸기: 서버가 거절하면 이유를 보여 주고 화면을 새로 부르지 않는다', async () => {
    actions.renameCampaignAction.mockResolvedValue({ok: false, error: '이름을 입력해 주세요.'});
    const {user} = renderActions();

    await user.click(screen.getByRole('button', {name: '이름 바꾸기'}));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', {name: '저장'}));

    expect(await within(dialog).findByText('이름을 입력해 주세요.')).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('채널 추가: 아무것도 안 고르면 추가 버튼이 잠겨 있고, 고른 새 채널만 서버에 보낸다', async () => {
    actions.addCampaignChannelsAction.mockResolvedValue({ok: true, data: {added: 1}});
    const {user} = renderActions();

    await user.click(screen.getByRole('button', {name: '채널 추가'}));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', {name: '링크 0개 추가'})).toBeDisabled();
    // 이미 있는 채널은 잠겨 있다
    expect(within(dialog).getByRole('checkbox', {name: /유튜브/})).toBeDisabled();
    // 목적지는 기존 링크의 주소로 채워져 있다
    expect(within(dialog).getByLabelText(/목적지 주소/)).toHaveValue('https://shop.test/event');

    await user.click(within(dialog).getByRole('checkbox', {name: /카카오톡/}));
    await user.click(within(dialog).getByRole('button', {name: '링크 1개 추가'}));

    expect(actions.addCampaignChannelsAction).toHaveBeenCalledWith({
      campaignId: 'camp-1',
      presetIds: ['p2'],
      destination: 'https://shop.test/event',
    });
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('보관: 확인 창에서 「보관」을 눌러야 서버에 보낸다', async () => {
    actions.setCampaignArchivedAction.mockResolvedValue({ok: true});
    const {user} = renderActions();

    await user.click(screen.getByRole('button', {name: '보관'}));
    expect(actions.setCampaignArchivedAction).not.toHaveBeenCalled();

    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/이미 뿌린 링크는 계속 열리고/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', {name: '보관'}));

    await vi.waitFor(() =>
      expect(actions.setCampaignArchivedAction).toHaveBeenCalledWith({
        campaignId: 'camp-1',
        archived: true,
      })
    );
  });

  it('보관: 확인 창에서 취소하면 아무것도 보내지 않는다', async () => {
    const {user} = renderActions();

    await user.click(screen.getByRole('button', {name: '보관'}));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', {name: '취소'}));

    expect(actions.setCampaignArchivedAction).not.toHaveBeenCalled();
  });

  it('보관된 캠페인은 「꺼내기」 버튼이 나오고, 누르면 보관을 푼다', async () => {
    actions.setCampaignArchivedAction.mockResolvedValue({ok: true});
    const {user} = renderActions(true);

    expect(screen.queryByRole('button', {name: '보관'})).toBeNull();
    await user.click(screen.getByRole('button', {name: '꺼내기'}));
    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', {name: '꺼내기'}));

    await vi.waitFor(() =>
      expect(actions.setCampaignArchivedAction).toHaveBeenCalledWith({
        campaignId: 'camp-1',
        archived: false,
      })
    );
  });
});
