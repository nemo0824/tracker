/** @vitest-environment jsdom */
import {screen} from '@testing-library/react';
import {describe, expect, it, vi} from 'vitest';

import {renderWithApp} from '@/test/render';

import {ChannelPicker, type PresetOption} from '../ChannelPicker';

vi.mock('next/link', () => ({
  default: ({href, children}: {href: string; children: React.ReactNode}) => (
    <a href={href}>{children}</a>
  ),
}));

const presets: PresetOption[] = [
  {id: 'p1', label: '유튜브', source: 'youtube', medium: 'video'},
  {id: 'p2', label: '카카오톡', source: 'kakao', medium: 'messenger'},
];

describe('ChannelPicker', () => {
  it('채널이 하나도 없으면 설정으로 가는 안내를 보여 준다', () => {
    renderWithApp(<ChannelPicker presets={[]} selected={[]} onToggle={vi.fn()} />);

    expect(screen.getByRole('link', {name: '설정에서 채널을 추가'})).toHaveAttribute(
      'href',
      '/settings'
    );
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('체크하면 어떤 채널을 켰는지 알려 준다', async () => {
    const onToggle = vi.fn();
    const {user} = renderWithApp(
      <ChannelPicker presets={presets} selected={['p1']} onToggle={onToggle} />
    );

    expect(screen.getByRole('checkbox', {name: /유튜브/})).toBeChecked();
    await user.click(screen.getByRole('checkbox', {name: /카카오톡/}));

    expect(onToggle).toHaveBeenCalledWith('p2', true);
  });

  it('이미 링크가 있는 채널은 「있음」으로 잠겨 있어 다시 고를 수 없다', async () => {
    const onToggle = vi.fn();
    const {user} = renderWithApp(
      <ChannelPicker presets={presets} selected={[]} onToggle={onToggle} disabledIds={['p1']} />
    );

    const locked = screen.getByRole('checkbox', {name: /유튜브/});
    expect(locked).toBeDisabled();
    expect(locked).toBeChecked();
    expect(screen.getByText(/있음/)).toBeInTheDocument();

    await user.click(locked);
    expect(onToggle).not.toHaveBeenCalled();
  });
});
