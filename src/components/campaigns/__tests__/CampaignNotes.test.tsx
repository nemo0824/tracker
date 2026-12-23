/** @vitest-environment jsdom */
import {screen} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';

import {renderWithApp} from '@/test/render';

import {ChartNotes} from '../ChartNotes';
import {NoteEditor} from '../NoteEditor';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({useRouter: () => ({refresh})}));

const actions = vi.hoisted(() => ({
  updateCampaignNoteAction: vi.fn(),
  addChartNoteAction: vi.fn(),
  removeChartNoteAction: vi.fn(),
}));
vi.mock('@/server/actions', () => actions);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('NoteEditor', () => {
  it('고치기 전에는 저장 버튼이 잠겨 있고, 저장하면 다시 잠긴다', async () => {
    actions.updateCampaignNoteAction.mockResolvedValue({ok: true});
    const {user} = renderWithApp(<NoteEditor campaignId="c1" initialNote="첫 메모" />);
    const save = screen.getByRole('button', {name: '메모 저장'});
    expect(screen.getByLabelText('메모')).toHaveValue('첫 메모');
    expect(save).toBeDisabled();

    await user.type(screen.getByLabelText('메모'), ' 추가');
    await user.click(save);

    expect(actions.updateCampaignNoteAction).toHaveBeenCalledWith({
      campaignId: 'c1',
      note: '첫 메모 추가',
    });
    await vi.waitFor(() => expect(save).toBeDisabled());
    expect(screen.getByLabelText('메모')).toHaveValue('첫 메모 추가');
  });

  it('연결이 끊기면 이유를 보여 주고 적은 내용은 남긴다', async () => {
    actions.updateCampaignNoteAction.mockRejectedValue(new Error('network'));
    const {user} = renderWithApp(<NoteEditor campaignId="c1" initialNote="" />);

    await user.type(screen.getByLabelText('메모'), '메모');
    await user.click(screen.getByRole('button', {name: '메모 저장'}));

    expect(await screen.findByText(/저장하지 못했습니다/)).toBeVisible();
    expect(screen.getByLabelText('메모')).toHaveValue('메모');
    expect(screen.getByRole('button', {name: '메모 저장'})).toBeEnabled();
  });
});

describe('ChartNotes', () => {
  const notes = [{id: 'n1', day: '2026-12-16', text: '릴스 게시'}];

  it('추가하면 날짜와 메모를 보내고, 메모 칸만 비운다', async () => {
    actions.addChartNoteAction.mockResolvedValue({ok: true});
    const {user} = renderWithApp(
      <ChartNotes campaignId="c1" notes={[]} today="2026-12-17" canEdit />
    );

    const text = screen.getByLabelText(/그래프 메모/);
    await user.type(text, '1편 게시');
    await user.click(screen.getByRole('button', {name: '추가'}));

    expect(actions.addChartNoteAction).toHaveBeenCalledWith({
      campaignId: 'c1',
      day: '2026-12-17',
      text: '1편 게시',
    });
    await vi.waitFor(() => expect(text).toHaveValue(''));
    expect(screen.getByLabelText(/날짜/)).toHaveValue('2026-12-17');
    expect(refresh).toHaveBeenCalled();
  });

  it('지우기가 거절되면 이유를 알려 주고 화면을 새로 부르지 않는다', async () => {
    actions.removeChartNoteAction.mockResolvedValue({ok: false, error: '메모가 없습니다.'});
    const {user} = renderWithApp(
      <ChartNotes campaignId="c1" notes={notes} today="2026-12-17" canEdit />
    );

    await user.click(screen.getByRole('button', {name: '2026-12-16 릴스 게시 메모 지우기'}));

    expect(await screen.findByText('메모가 없습니다.')).toBeVisible();
    expect(refresh).not.toHaveBeenCalled();
  });
});
