/** @vitest-environment jsdom */
import {screen, within} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';

import {renderWithApp} from '@/test/render';

import {MemberTable, type MemberRow} from '../MemberTable';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({useRouter: () => ({refresh})}));

const actions = vi.hoisted(() => ({
  rotateMemberKeyAction: vi.fn(),
  setMemberStatusAction: vi.fn(),
}));
vi.mock('@/server/actions', () => actions);

function member(overrides: Partial<MemberRow>): MemberRow {
  return {
    id: 'u1',
    name: '회원',
    email: 'member@example.com',
    status: 'active',
    createdAt: '2026-12-01T00:00:00.000Z',
    apiKey: 'trk_member_key',
    linkCount: 3,
    isSelf: false,
    isSuperAdmin: false,
    ...overrides,
  };
}

describe('MemberTable', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('승인 대기 회원은 키를 보여 주지 않고, 승인하면 사용 중으로 바꾼다', async () => {
    actions.setMemberStatusAction.mockResolvedValue({ok: true});
    const {user} = renderWithApp(<MemberTable members={[member({status: 'pending'})]} />);

    const row = screen.getByRole('row', {name: /member@example.com/});
    expect(within(row).getByText('승인 대기')).toBeVisible();
    expect(within(row).getByText('승인 후 발급')).toBeVisible();
    expect(within(row).queryByText('trk_member_key')).toBeNull();

    await user.click(within(row).getByRole('button', {name: '승인'}));

    expect(actions.setMemberStatusAction).toHaveBeenCalledWith({userId: 'u1', status: 'active'});
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('정지는 확인 창을 거친 뒤에만 서버에 보낸다', async () => {
    actions.setMemberStatusAction.mockResolvedValue({ok: true});
    const {user} = renderWithApp(<MemberTable members={[member({})]} />);

    await user.click(screen.getByRole('button', {name: '정지'}));
    expect(actions.setMemberStatusAction).not.toHaveBeenCalled();

    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/만든 짧은 링크도 이동을 멈춥니다/)).toBeVisible();
    await user.click(within(dialog).getByRole('button', {name: '정지'}));

    await vi.waitFor(() =>
      expect(actions.setMemberStatusAction).toHaveBeenCalledWith({
        userId: 'u1',
        status: 'suspended',
      })
    );
  });

  it('정지된 회원은 「다시 승인」 버튼이 나온다', () => {
    renderWithApp(<MemberTable members={[member({status: 'suspended'})]} />);

    expect(screen.getByRole('button', {name: '다시 승인'})).toBeVisible();
  });

  it('내 계정은 정지할 수 없게 버튼 대신 「내 계정」만 보인다', () => {
    renderWithApp(<MemberTable members={[member({isSelf: true, isSuperAdmin: true})]} />);

    expect(screen.getByText('내 계정')).toBeVisible();
    expect(screen.getByText('관리자')).toBeVisible();
    expect(screen.queryByRole('button', {name: '정지'})).toBeNull();
  });

  it('키 새로 발급은 확인 창을 거친 뒤에만 서버에 보낸다', async () => {
    actions.rotateMemberKeyAction.mockResolvedValue({ok: true});
    const {user} = renderWithApp(<MemberTable members={[member({})]} />);

    await user.click(screen.getByRole('button', {name: '새로 발급'}));
    expect(actions.rotateMemberKeyAction).not.toHaveBeenCalled();

    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByText(/이전 키로 보내는 수집은 바로 거절됩니다/)).toBeVisible();
    await user.click(within(dialog).getByRole('button', {name: '새로 발급'}));

    await vi.waitFor(() =>
      expect(actions.rotateMemberKeyAction).toHaveBeenCalledWith({userId: 'u1'})
    );
  });

  it('회원이 없으면 없다고 보여 준다', () => {
    renderWithApp(<MemberTable members={[]} />);

    expect(screen.getByText('회원이 없습니다.')).toBeVisible();
  });
});
