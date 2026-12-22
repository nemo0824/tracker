/** @vitest-environment jsdom */
import {screen, within} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';

import {renderWithApp} from '@/test/render';

import {TeamSection, type TeamState} from '../TeamSection';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({useRouter: () => ({refresh})}));

const actions = vi.hoisted(() => ({
  changeTeamMemberAction: vi.fn(),
  setTeamDomainAction: vi.fn(),
}));
vi.mock('@/server/actions', () => actions);

const owner = {userId: 'u0', name: '주인', email: 'owner@example.com', role: 'owner'} as const;
const viewer = {userId: 'u1', name: '김보기', email: 'kim@example.com', role: 'viewer'} as const;

function team(overrides: Partial<TeamState>): TeamState {
  return {domain: null, ownerDomain: 'example.com', members: [owner], ...overrides};
}

describe('TeamSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('개인 Gmail 주인은 팀을 열 수 없다고 안내하고 버튼이 잠겨 있다', () => {
    renderWithApp(<TeamSection team={team({ownerDomain: null})} />);

    expect(
      screen.getByText(/회사 구글 계정\(구글 워크스페이스\)으로 로그인한 주인만/)
    ).toBeVisible();
    expect(screen.getByRole('button', {name: '팀 열기'})).toBeDisabled();
  });

  it('회사 계정 주인은 자기 회사 도메인으로 팀을 연다', async () => {
    actions.setTeamDomainAction.mockResolvedValue({ok: true});
    const {user} = renderWithApp(<TeamSection team={team({})} />);

    await user.click(screen.getByRole('button', {name: '@example.com 팀 열기'}));

    expect(actions.setTeamDomainAction).toHaveBeenCalledWith({enabled: true});
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('팀이 열려 있으면 「자동 참여 닫기」가 나오고, 누르면 닫는다', async () => {
    actions.setTeamDomainAction.mockResolvedValue({ok: true});
    const {user} = renderWithApp(<TeamSection team={team({domain: 'example.com'})} />);

    expect(screen.getByText(/승인 없이 .보기. 팀원으로 들어옵니다/)).toBeVisible();
    await user.click(screen.getByRole('button', {name: '자동 참여 닫기'}));

    expect(actions.setTeamDomainAction).toHaveBeenCalledWith({enabled: false});
  });

  it('팀 열기를 서버가 거절하면 화면을 새로 부르지 않는다', async () => {
    actions.setTeamDomainAction.mockResolvedValue({
      ok: false,
      error: '이미 다른 사이트가 이 도메인으로 팀을 열었습니다.',
    });
    const {user} = renderWithApp(<TeamSection team={team({})} />);

    await user.click(screen.getByRole('button', {name: '@example.com 팀 열기'}));

    await vi.waitFor(() => expect(actions.setTeamDomainAction).toHaveBeenCalled());
    expect(refresh).not.toHaveBeenCalled();
  });

  it('팀원이 없으면 없다고 알려 주고, 주인은 목록에 넣지 않는다', () => {
    renderWithApp(<TeamSection team={team({domain: 'example.com'})} />);

    expect(screen.getByText('아직 들어온 팀원이 없습니다.')).toBeVisible();
    expect(screen.queryByText('owner@example.com')).toBeNull();
  });

  it('팀원 역할을 「편집」으로 바꾸면 그 사람만 서버에 보낸다', async () => {
    actions.changeTeamMemberAction.mockResolvedValue({ok: true});
    const {user} = renderWithApp(
      <TeamSection team={team({domain: 'example.com', members: [owner, viewer]})} />
    );

    const roles = screen.getByRole('radiogroup', {name: '김보기 역할'});
    expect(within(roles).getByRole('radio', {name: '보기'})).toBeChecked();
    await user.click(within(roles).getByRole('radio', {name: '편집'}));

    expect(actions.changeTeamMemberAction).toHaveBeenCalledWith({userId: 'u1', next: 'editor'});
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('내보내기는 확인 창을 거친 뒤에만 서버에 보낸다', async () => {
    actions.changeTeamMemberAction.mockResolvedValue({ok: true});
    const {user} = renderWithApp(
      <TeamSection team={team({domain: 'example.com', members: [owner, viewer]})} />
    );

    await user.click(screen.getByRole('button', {name: '내보내기'}));
    expect(actions.changeTeamMemberAction).not.toHaveBeenCalled();

    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText('김보기 님을 팀에서 내보낼까요?')).toBeVisible();
    await user.click(within(dialog).getByRole('button', {name: '내보내기'}));

    await vi.waitFor(() =>
      expect(actions.changeTeamMemberAction).toHaveBeenCalledWith({userId: 'u1', next: 'removed'})
    );
  });
});
