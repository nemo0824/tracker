/** @vitest-environment jsdom */
import {screen} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';

import {renderWithApp} from '@/test/render';

import {CampaignList, type CampaignRow} from '../CampaignList';

const push = vi.fn();
vi.mock('next/navigation', () => ({useRouter: () => ({push, refresh: vi.fn()})}));
vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {href: string; children: React.ReactNode} & React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

function row(overrides: Partial<CampaignRow>): CampaignRow {
  return {
    id: 'c1',
    name: '가을 할인전',
    archived: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    linkCount: 3,
    clicks: 120,
    uniqueClicks: 100,
    bots: 4,
    visits: null,
    conversions: null,
    daily: [1, 2, 3, 4, 5, 6, 7],
    ...overrides,
  };
}

const rows = [
  row({}),
  row({id: 'c2', name: '12월 연말 이벤트'}),
  row({id: 'c3', name: '신제품 출시 영상', archived: true}),
];

describe('CampaignList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('편집 권한이 있으면 「새 캠페인」 버튼이 보인다', () => {
    renderWithApp(<CampaignList rows={rows} canEdit showArchived={false} />);

    expect(screen.getByRole('link', {name: '새 캠페인'})).toHaveAttribute('href', '/campaigns/new');
  });

  it('보기 팀원에게는 「새 캠페인」 버튼이 없고, CSV 받기는 그대로 있다', () => {
    renderWithApp(<CampaignList rows={rows} canEdit={false} showArchived={false} />);

    expect(screen.queryByRole('link', {name: '새 캠페인'})).toBeNull();
    expect(screen.getByRole('link', {name: 'CSV 받기'})).toHaveAttribute(
      'href',
      '/api/export/campaigns'
    );
  });

  it('보관함 버튼은 지금 보는 쪽의 반대편으로 가는 링크다', () => {
    const {unmount} = renderWithApp(<CampaignList rows={rows} canEdit showArchived={false} />);
    expect(screen.getByRole('link', {name: '보관함 보기'})).toHaveAttribute(
      'href',
      '/campaigns?archived=1'
    );
    unmount();

    renderWithApp(<CampaignList rows={rows} canEdit showArchived />);
    expect(screen.getByRole('link', {name: '진행 중만 보기'})).toHaveAttribute(
      'href',
      '/campaigns'
    );
  });

  it('보관한 캠페인은 이름 아래에 「보관됨」이 붙는다', () => {
    renderWithApp(<CampaignList rows={rows} canEdit showArchived />);

    const archivedRow = screen.getByRole('row', {name: /신제품 출시 영상/});
    expect(archivedRow).toHaveTextContent('보관됨 · 링크 3개');
    expect(screen.getByRole('row', {name: /가을 할인전/})).not.toHaveTextContent('보관됨');
  });

  it('이름 아래에 클릭·고유 숫자를 한 줄 더 둔다 (폰에서는 숫자 칸이 화면 밖이라)', () => {
    renderWithApp(
      <CampaignList rows={[row({clicks: 1200, uniqueClicks: 980})]} canEdit showArchived={false} />
    );

    const line = screen.getByText('클릭 1,200 · 고유 980');
    expect(line).toHaveClass('sm:hidden');
  });

  it('이름으로 찾으면 맞는 캠페인만 남고 개수도 따라 바뀐다', async () => {
    const {user} = renderWithApp(<CampaignList rows={rows} canEdit showArchived />);
    expect(screen.getByText('캠페인 3개')).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText('캠페인 이름으로 찾기'), '연말');

    expect(screen.getByRole('row', {name: /12월 연말 이벤트/})).toBeInTheDocument();
    expect(screen.queryByRole('row', {name: /가을 할인전/})).toBeNull();
    expect(screen.getByText('캠페인 1개')).toBeInTheDocument();
  });

  it('찾는 이름이 없으면 「찾는 캠페인이 없습니다」를 보여 준다', async () => {
    const {user} = renderWithApp(<CampaignList rows={rows} canEdit showArchived={false} />);

    await user.type(screen.getByPlaceholderText('캠페인 이름으로 찾기'), '없는이름');

    expect(screen.getByText('찾는 캠페인이 없습니다.')).toBeInTheDocument();
  });

  it('진행 중인 캠페인이 하나도 없으면 보관함을 확인하라고 안내한다', () => {
    renderWithApp(<CampaignList rows={[]} canEdit showArchived={false} />);

    expect(screen.getByText(/새 캠페인을 만들거나 보관함을 확인해 보세요/)).toBeInTheDocument();
  });

  it('줄을 누르면 그 캠페인 상세로 간다', async () => {
    const {user} = renderWithApp(<CampaignList rows={rows} canEdit showArchived={false} />);

    await user.click(screen.getByRole('row', {name: /가을 할인전/}));

    expect(push).toHaveBeenCalledWith('/campaigns/c1');
  });
});
