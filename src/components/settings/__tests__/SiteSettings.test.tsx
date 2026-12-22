/** @vitest-environment jsdom */
import {screen, within} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';

import {renderWithApp} from '@/test/render';

import {SiteSettings, type SiteSettingsProps} from '../SiteSettings';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({useRouter: () => ({refresh})}));

const actions = vi.hoisted(() => ({
  addPresetAction: vi.fn(),
  removePresetAction: vi.fn(),
  setConversionEventsAction: vi.fn(),
  updateSiteAction: vi.fn(),
  // 같은 화면에 함께 그려지는 정기 리포트·팀 구역이 불러오는 것들
  clearReportSettingAction: vi.fn(),
  saveReportSettingAction: vi.fn(),
  sendTestReportAction: vi.fn(),
  setReportFrequencyAction: vi.fn(),
  changeTeamMemberAction: vi.fn(),
  setTeamDomainAction: vi.fn(),
}));
vi.mock('@/server/actions', () => actions);

function props(overrides: Partial<SiteSettingsProps> = {}): SiteSettingsProps {
  return {
    site: {
      name: '우리 가게',
      domain: 'shop.test',
      defaultDestination: 'https://shop.test',
      apiKey: 'trk_test_key_1234',
      conversionEvents: ['문의'],
    },
    presets: [{id: 'p1', label: '유튜브', source: 'youtube', medium: 'video'}],
    install: {lastReceivedAt: null, visits24h: 0},
    report: null,
    reportFrequency: 'weekly',
    mail: {available: false, address: null},
    baseUrl: 'https://go.test',
    team: {domain: null, ownerDomain: null, members: []},
    ...overrides,
  };
}

/** 사이트 정보 폼의 저장 버튼. 같은 화면의 정기 리포트 구역에도 「저장」이 있어서 폼 안에서 찾는다 */
function siteSaveButton() {
  const form = screen.getByLabelText('사이트 이름').closest('form');
  if (!form) throw new Error('사이트 정보 폼을 찾지 못했습니다');
  return within(form).getByRole('button', {name: '저장'});
}

describe('SiteSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('사이트 정보', () => {
    it('고친 값을 저장하면 세 칸을 함께 서버에 보낸다', async () => {
      actions.updateSiteAction.mockResolvedValue({ok: true});
      const {user} = renderWithApp(<SiteSettings {...props()} />);

      const name = screen.getByLabelText('사이트 이름');
      await user.clear(name);
      await user.type(name, '새 가게');
      await user.click(siteSaveButton());

      expect(actions.updateSiteAction).toHaveBeenCalledWith({
        name: '새 가게',
        domain: 'shop.test',
        defaultDestination: 'https://shop.test',
      });
      await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
    });

    it('서버가 거절하면 이유를 보여 주고 화면을 새로 부르지 않는다', async () => {
      actions.updateSiteAction.mockResolvedValue({
        ok: false,
        error: '도메인 형식이 올바르지 않습니다.',
      });
      const {user} = renderWithApp(<SiteSettings {...props()} />);

      await user.click(siteSaveButton());

      expect(await screen.findByText('도메인 형식이 올바르지 않습니다.')).toBeVisible();
      expect(refresh).not.toHaveBeenCalled();
    });
  });

  describe('채널', () => {
    it('새 채널을 추가하면 세 값을 보내고 입력칸을 비운다', async () => {
      actions.addPresetAction.mockResolvedValue({ok: true});
      const {user} = renderWithApp(<SiteSettings {...props()} />);

      const label = screen.getByLabelText(/채널 이름/);
      await user.type(label, '틱톡');
      await user.type(screen.getByLabelText(/utm_source/), 'tiktok');
      await user.type(screen.getByLabelText(/utm_medium/), 'social');
      const form = label.closest('form');
      if (!form) throw new Error('채널 추가 폼을 찾지 못했습니다');
      await user.click(within(form).getByRole('button', {name: '추가'}));

      expect(actions.addPresetAction).toHaveBeenCalledWith({
        label: '틱톡',
        source: 'tiktok',
        medium: 'social',
      });
      await vi.waitFor(() => expect(label).toHaveValue(''));
    });

    it('채널 지우기는 확인 창을 거친 뒤에만 서버에 보낸다', async () => {
      actions.removePresetAction.mockResolvedValue({ok: true});
      const {user} = renderWithApp(<SiteSettings {...props()} />);

      await user.click(screen.getByRole('button', {name: '유튜브 채널 지우기'}));
      expect(actions.removePresetAction).not.toHaveBeenCalled();

      const dialog = await screen.findByRole('alertdialog');
      expect(within(dialog).getByText(/이미 만든 링크는 그대로 남습니다/)).toBeVisible();
      await user.click(within(dialog).getByRole('button', {name: '지우기'}));

      await vi.waitFor(() =>
        expect(actions.removePresetAction).toHaveBeenCalledWith({presetId: 'p1'})
      );
    });

    it('채널이 하나도 없으면 추가하라고 안내한다', () => {
      renderWithApp(<SiteSettings {...props({presets: []})} />);

      expect(screen.getByText('채널이 없습니다. 아래에서 추가하세요.')).toBeVisible();
    });
  });

  describe('SDK 설치', () => {
    it('도메인이 비어 있으면 도메인부터 저장하라고 알려 준다', () => {
      const base = props();
      renderWithApp(<SiteSettings {...props({site: {...base.site, domain: ''}})} />);

      expect(screen.getByText(/먼저 위의 .도메인.을 저장하세요/)).toBeVisible();
    });

    it('아직 수집을 받은 적이 없으면 설치 코드를 붙이라고 알려 준다', () => {
      renderWithApp(<SiteSettings {...props()} />);

      expect(screen.getByText(/아직 받은 수집이 없습니다/)).toBeVisible();
    });

    it('수집을 받았으면 최근 24시간 방문 수와 함께 「설치됨」을 보여 준다', () => {
      renderWithApp(
        <SiteSettings
          {...props({install: {lastReceivedAt: '2026-12-20T03:00:00.000Z', visits24h: 1234}})}
        />
      );

      expect(screen.getByText(/설치됨 · 마지막 수신 .* 최근 24시간 방문 1,234/)).toBeVisible();
    });

    it('설치 코드에 이 사이트의 키와 서버 주소가 들어 있다', () => {
      renderWithApp(<SiteSettings {...props()} />);

      expect(
        screen.getByText(
          '<script src="https://go.test/sdk.js" data-api-key="trk_test_key_1234" data-endpoint="https://go.test/api/collect" defer></script>'
        )
      ).toBeVisible();
    });
  });

  describe('전환', () => {
    it('이름을 추가하면 기존 목록에 붙여 전체를 저장한다', async () => {
      actions.setConversionEventsAction.mockResolvedValue({ok: true});
      const {user} = renderWithApp(<SiteSettings {...props()} />);

      const input = screen.getByLabelText(/이벤트 이름/);
      await user.type(input, ' 구매 ');
      const form = input.closest('form');
      if (!form) throw new Error('전환 추가 폼을 찾지 못했습니다');
      await user.click(within(form).getByRole('button', {name: '추가'}));

      expect(actions.setConversionEventsAction).toHaveBeenCalledWith({names: ['문의', '구매']});
      await vi.waitFor(() => expect(input).toHaveValue(''));
    });

    it('이미 있는 이름은 서버에 보내지 않고 바로 알려 준다', async () => {
      const {user} = renderWithApp(<SiteSettings {...props()} />);

      const input = screen.getByLabelText(/이벤트 이름/);
      await user.type(input, '문의');
      const form = input.closest('form');
      if (!form) throw new Error('전환 추가 폼을 찾지 못했습니다');
      await user.click(within(form).getByRole('button', {name: '추가'}));

      expect(await screen.findByText('이미 있는 이름입니다.')).toBeVisible();
      expect(actions.setConversionEventsAction).not.toHaveBeenCalled();
    });

    it('빼기를 누르면 그 이름만 뺀 목록을 저장한다', async () => {
      actions.setConversionEventsAction.mockResolvedValue({ok: true});
      const base = props();
      const {user} = renderWithApp(
        <SiteSettings {...props({site: {...base.site, conversionEvents: ['문의', '구매']}})} />
      );

      await user.click(screen.getByRole('button', {name: '문의 전환에서 빼기'}));

      expect(actions.setConversionEventsAction).toHaveBeenCalledWith({names: ['구매']});
    });

    it('하나도 없으면 전환이 0으로 보인다고 알려 준다', () => {
      const base = props();
      renderWithApp(<SiteSettings {...props({site: {...base.site, conversionEvents: []}})} />);

      expect(screen.getByText(/지정하기 전에는 전환이 0으로 보입니다/)).toBeVisible();
    });
  });
});
