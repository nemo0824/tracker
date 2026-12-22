/** @vitest-environment jsdom */
import {screen} from '@testing-library/react';
import {beforeEach, describe, expect, it, vi} from 'vitest';

import {renderWithApp} from '@/test/render';

import {ReportSection, type MailOption, type ReportState} from '../ReportSection';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({useRouter: () => ({refresh})}));

const actions = vi.hoisted(() => ({
  clearReportSettingAction: vi.fn(),
  saveReportSettingAction: vi.fn(),
  sendTestReportAction: vi.fn(),
  setReportFrequencyAction: vi.fn(),
}));
vi.mock('@/server/actions', () => actions);

const noMail: MailOption = {available: false, address: null};
const mailOk: MailOption = {available: true, address: 'me@example.com'};
const slackReport: ReportState = {
  channel: 'slack',
  description: 'Slack (…abcd)',
  lastSentAt: null,
};

describe('ReportSection', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('받을 곳이 없으면 저장 버튼만 있고 끄기·시험 발송은 없다', () => {
    renderWithApp(<ReportSection report={null} frequency="weekly" mail={noMail} />);

    expect(screen.getByText(/받을 곳을 저장하면 매주 월요일 오전 9시에 지난 7일/)).toBeVisible();
    expect(screen.getByRole('button', {name: '저장'})).toBeVisible();
    expect(screen.queryByRole('button', {name: '끄기'})).toBeNull();
    expect(screen.queryByRole('button', {name: '지금 시험 발송'})).toBeNull();
  });

  it('Slack 웹훅 주소를 저장하면 그 값만 서버에 보내고 입력칸을 비운다', async () => {
    actions.saveReportSettingAction.mockResolvedValue({ok: true});
    const {user} = renderWithApp(<ReportSection report={null} frequency="weekly" mail={noMail} />);

    const input = screen.getByLabelText(/Slack 웹훅 주소/);
    await user.type(input, 'https://hooks.slack.com/services/T/B/X');
    await user.click(screen.getByRole('button', {name: '저장'}));

    expect(actions.saveReportSettingAction).toHaveBeenCalledWith({
      channel: 'slack',
      webhookUrl: 'https://hooks.slack.com/services/T/B/X',
    });
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(input).toHaveValue('');
  });

  it('텔레그램을 고르면 봇 토큰·채팅 ID 칸으로 바뀌고 두 값을 보낸다', async () => {
    actions.saveReportSettingAction.mockResolvedValue({ok: true});
    const {user} = renderWithApp(<ReportSection report={null} frequency="weekly" mail={noMail} />);

    await user.click(screen.getByRole('radio', {name: '텔레그램'}));
    expect(screen.queryByLabelText(/Slack 웹훅 주소/)).toBeNull();
    await user.type(screen.getByLabelText(/봇 토큰/), '123:ABC');
    await user.type(screen.getByLabelText(/채팅 ID/), '-100123');
    await user.click(screen.getByRole('button', {name: '저장'}));

    expect(actions.saveReportSettingAction).toHaveBeenCalledWith({
      channel: 'telegram',
      botToken: '123:ABC',
      chatId: '-100123',
    });
  });

  it('메일 발송 설정이 없으면 메일은 고를 수 없다', () => {
    renderWithApp(<ReportSection report={null} frequency="weekly" mail={noMail} />);

    expect(screen.getByRole('radio', {name: '메일'})).toBeDisabled();
  });

  it('메일을 쓸 수 있으면 입력 없이 로그인 메일로 보낸다고 알려 주고 채널만 저장한다', async () => {
    actions.saveReportSettingAction.mockResolvedValue({ok: true});
    const {user} = renderWithApp(<ReportSection report={null} frequency="weekly" mail={mailOk} />);

    await user.click(screen.getByRole('radio', {name: '메일'}));
    expect(screen.getByText('me@example.com 로 보냅니다. 입력할 것은 없습니다.')).toBeVisible();
    await user.click(screen.getByRole('button', {name: '저장'}));

    expect(actions.saveReportSettingAction).toHaveBeenCalledWith({channel: 'email'});
  });

  it('이미 받을 곳이 있으면 지금 상태와 끄기·시험 발송 버튼을 보여 준다', async () => {
    actions.sendTestReportAction.mockResolvedValue({ok: true});
    const {user} = renderWithApp(
      <ReportSection report={slackReport} frequency="daily" mail={noMail} />
    );

    expect(
      screen.getByText(/Slack \(…abcd\)에 매일 오전 9시에 보내는 중 · 아직 보낸 적 없음/)
    ).toBeVisible();
    expect(screen.getByRole('button', {name: '바꿔서 저장'})).toBeVisible();

    await user.click(screen.getByRole('button', {name: '지금 시험 발송'}));
    await vi.waitFor(() => expect(actions.sendTestReportAction).toHaveBeenCalled());
    // 시험 발송은 설정을 바꾸지 않으므로 화면을 새로 부르지 않는다
    expect(refresh).not.toHaveBeenCalled();
  });

  it('끄기를 누르면 받을 곳을 지우고 화면을 새로 부른다', async () => {
    actions.clearReportSettingAction.mockResolvedValue({ok: true});
    const {user} = renderWithApp(
      <ReportSection report={slackReport} frequency="daily" mail={noMail} />
    );

    await user.click(screen.getByRole('button', {name: '끄기'}));

    await vi.waitFor(() => expect(actions.clearReportSettingAction).toHaveBeenCalled());
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it('주기를 바꾸면 고른 주기를 서버에 보낸다', async () => {
    actions.setReportFrequencyAction.mockResolvedValue({ok: true});
    const {user} = renderWithApp(<ReportSection report={null} frequency="weekly" mail={noMail} />);

    await user.click(screen.getByRole('radio', {name: '매월 1일'}));

    expect(actions.setReportFrequencyAction).toHaveBeenCalledWith('monthly');
  });

  it('서버가 거절하면 이유를 알림으로 보여 주고 입력한 값은 남긴다', async () => {
    actions.saveReportSettingAction.mockResolvedValue({
      ok: false,
      error: 'Slack 웹훅 주소가 아닙니다.',
    });
    const {user} = renderWithApp(<ReportSection report={null} frequency="weekly" mail={noMail} />);

    const input = screen.getByLabelText(/Slack 웹훅 주소/);
    await user.type(input, 'https://example.com/x');
    await user.click(screen.getByRole('button', {name: '저장'}));

    expect(await screen.findByRole('alert')).toHaveTextContent('Slack 웹훅 주소가 아닙니다.');
    expect(input).toHaveValue('https://example.com/x');
    expect(refresh).not.toHaveBeenCalled();
  });
});
