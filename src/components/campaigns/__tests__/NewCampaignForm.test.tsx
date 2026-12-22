/** @vitest-environment jsdom */
import {screen} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';

import {renderWithApp} from '@/test/render';

import {NewCampaignForm} from '../NewCampaignForm';

const push = vi.fn();
const back = vi.fn();
vi.mock('next/navigation', () => ({useRouter: () => ({push, back, refresh: vi.fn()})}));
vi.mock('next/link', () => ({
  default: ({href, children}: {href: string; children: React.ReactNode}) => (
    <a href={href}>{children}</a>
  ),
}));

const actions = vi.hoisted(() => ({createCampaignAction: vi.fn()}));
vi.mock('@/server/actions', () => actions);

const presets = [
  {id: 'p1', label: '유튜브', source: 'youtube', medium: 'video'},
  {id: 'p2', label: '카카오톡', source: 'kakao', medium: 'messenger'},
];

function renderForm() {
  return renderWithApp(
    <NewCampaignForm presets={presets} defaultDestination="https://shop.test" />
  );
}

describe('NewCampaignForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('처음엔 모든 채널이 켜져 있고 목적지는 사이트 주소로 채워져 있다', () => {
    renderForm();

    expect(screen.getByRole('checkbox', {name: /유튜브/})).toBeChecked();
    expect(screen.getByRole('checkbox', {name: /카카오톡/})).toBeChecked();
    expect(screen.getByLabelText(/목적지 주소/)).toHaveValue('https://shop.test');
    expect(screen.getByRole('button', {name: '링크 2개 만들기'})).toBeEnabled();
  });

  it('채널을 다 끄면 만들기 버튼이 잠긴다', async () => {
    const {user} = renderForm();

    await user.click(screen.getByRole('checkbox', {name: /유튜브/}));
    expect(screen.getByRole('button', {name: '링크 1개 만들기'})).toBeEnabled();
    await user.click(screen.getByRole('checkbox', {name: /카카오톡/}));

    expect(screen.getByRole('button', {name: '링크 0개 만들기'})).toBeDisabled();
  });

  it('만들면 입력한 값을 서버에 보내고 새 캠페인 상세로 간다', async () => {
    actions.createCampaignAction.mockResolvedValue({ok: true, data: {campaignId: 'new-1'}});
    const {user} = renderForm();

    await user.type(screen.getByLabelText(/캠페인 이름/), '12월 연말 이벤트');
    await user.click(screen.getByRole('checkbox', {name: /카카오톡/}));
    await user.type(screen.getByLabelText(/메모/), '연말 한정');
    await user.click(screen.getByRole('button', {name: '링크 1개 만들기'}));

    expect(actions.createCampaignAction).toHaveBeenCalledWith({
      name: '12월 연말 이벤트',
      destination: 'https://shop.test',
      presetIds: ['p1'],
      note: '연말 한정',
    });
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/campaigns/new-1'));
  });

  it('서버가 거절하면 이유를 알림으로 보여 주고 화면을 옮기지 않는다', async () => {
    actions.createCampaignAction.mockResolvedValue({
      ok: false,
      error: '캠페인 이름을 입력해 주세요.',
    });
    const {user} = renderForm();

    await user.click(screen.getByRole('button', {name: '링크 2개 만들기'}));

    expect(await screen.findByRole('alert')).toHaveTextContent('캠페인 이름을 입력해 주세요.');
    expect(push).not.toHaveBeenCalled();
  });

  it('서버 연결이 끊겨도 멈추지 않고 다시 시도하라고 알려 준다', async () => {
    actions.createCampaignAction.mockRejectedValue(new Error('network'));
    const {user} = renderForm();

    await user.click(screen.getByRole('button', {name: '링크 2개 만들기'}));

    expect(await screen.findByRole('alert')).toHaveTextContent('저장하지 못했습니다');
    expect(screen.getByRole('button', {name: '링크 2개 만들기'})).toBeEnabled();
  });

  it('취소를 누르면 이전 화면으로 돌아간다', async () => {
    const {user} = renderForm();

    await user.click(screen.getByRole('button', {name: '취소'}));

    expect(back).toHaveBeenCalled();
    expect(actions.createCampaignAction).not.toHaveBeenCalled();
  });
});
