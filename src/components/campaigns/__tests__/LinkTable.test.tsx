/** @vitest-environment jsdom */
import {screen, within} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';

import {renderWithApp} from '@/test/render';

import {LinkTable, type LinkRow} from '../LinkTable';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({useRouter: () => ({refresh, push: vi.fn()})}));

const actions = vi.hoisted(() => ({
  setLinkArchivedAction: vi.fn(),
  updateLinkDestinationAction: vi.fn(),
}));
vi.mock('@/server/actions', () => actions);

const link: LinkRow = {
  id: 'link-1',
  code: 'abc123',
  channel: '네이버 블로그',
  destinationUrl: 'https://shop.test/event',
  utmSource: 'naver_blog',
  utmMedium: 'blog',
  archived: false,
  clicks: 1234,
  uniqueClicks: 1000,
  bots: 7,
  visits: null,
  conversions: null,
};

function renderTable(overrides: {canEdit: boolean; links?: LinkRow[]}) {
  return renderWithApp(
    <LinkTable
      links={overrides.links ?? [link]}
      baseUrl="https://go.test"
      campaignSlug="12월_이벤트"
      canEdit={overrides.canEdit}
    />
  );
}

describe('LinkTable', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('짧은 주소와 숫자를 보여 주고, SDK 설치 전(방문·전환 없음)은 — 로 표시한다', () => {
    renderTable({canEdit: true});

    const row = screen.getByRole('row', {name: /네이버 블로그/});
    expect(within(row).getByText('go.test/r/abc123')).toBeInTheDocument();
    expect(within(row).getByText('1,234')).toBeInTheDocument();
    expect(within(row).getAllByText('—')).toHaveLength(2);
  });

  it('채널 아래에 클릭·고유 숫자를 한 줄 더 둔다 (폰에서는 숫자 칸이 화면 밖이라)', () => {
    renderTable({canEdit: true});

    const row = screen.getByRole('row', {name: /네이버 블로그/});
    expect(within(row).getByText('클릭 1,234 · 고유 1,000')).toHaveClass('sm:hidden');
  });

  it('보기 팀원(canEdit=false)에게는 QR 만 보이고 목적지 바꾸기·보관 버튼이 없다', () => {
    renderTable({canEdit: false});

    expect(screen.getByRole('button', {name: '네이버 블로그 QR 코드'})).toBeInTheDocument();
    expect(screen.queryByRole('button', {name: '네이버 블로그 목적지 바꾸기'})).toBeNull();
    expect(screen.queryByRole('button', {name: '네이버 블로그 보관'})).toBeNull();
  });

  it('목적지를 바꾸면 서버에 새 주소를 보내고 화면을 새로 불러온다', async () => {
    actions.updateLinkDestinationAction.mockResolvedValue({ok: true});
    const {user} = renderTable({canEdit: true});

    await user.click(screen.getByRole('button', {name: '네이버 블로그 목적지 바꾸기'}));
    const dialog = await screen.findByRole('dialog');
    const input = within(dialog).getByLabelText(/목적지 주소/);
    await user.clear(input);
    await user.type(input, 'https://shop.test/new');
    await user.click(within(dialog).getByRole('button', {name: '저장'}));

    expect(actions.updateLinkDestinationAction).toHaveBeenCalledWith({
      linkId: 'link-1',
      destination: 'https://shop.test/new',
    });
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('서버가 거절하면 창을 닫지 않고 이유를 입력칸 아래에 보여 준다', async () => {
    actions.updateLinkDestinationAction.mockResolvedValue({
      ok: false,
      error: '주소 형식이 올바르지 않습니다.',
    });
    const {user} = renderTable({canEdit: true});

    await user.click(screen.getByRole('button', {name: '네이버 블로그 목적지 바꾸기'}));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', {name: '저장'}));

    expect(await within(dialog).findByText('주소 형식이 올바르지 않습니다.')).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('보관은 확인 창을 거친 뒤에만 서버에 보낸다', async () => {
    actions.setLinkArchivedAction.mockResolvedValue({ok: true});
    const {user} = renderTable({canEdit: true});

    await user.click(screen.getByRole('button', {name: '네이버 블로그 보관'}));
    expect(actions.setLinkArchivedAction).not.toHaveBeenCalled();

    const dialog = await screen.findByRole('alertdialog');
    await user.click(within(dialog).getByRole('button', {name: '보관'}));

    await vi.waitFor(() =>
      expect(actions.setLinkArchivedAction).toHaveBeenCalledWith({linkId: 'link-1', archived: true})
    );
  });

  it('보관된 링크는 「보관됨」 표시와 꺼내기 버튼을 보여 준다', () => {
    renderTable({canEdit: true, links: [{...link, archived: true}]});

    expect(screen.getByText('보관됨')).toBeInTheDocument();
    expect(screen.getByRole('button', {name: '네이버 블로그 꺼내기'})).toBeInTheDocument();
  });
});
