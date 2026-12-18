import {eq} from 'drizzle-orm';
import nodemailer from 'nodemailer';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {clicks, links, sites, user, utmPresets} from '@/db/schema';
import {createTestDb, seedUser} from '@/test/db';

import {createCampaignWithLinks} from '../campaigns';
import {addChartNote, listChartNotes, removeChartNote} from '../chartNotes';
import {csvCell, toCsv} from '../csv';
import {
  describeSetting,
  parseStoredSetting,
  reportSettingSchema,
  sendReport,
  toStoredConfig,
} from '../report/channels';
import {createMailer, deliverableAddress} from '../report/mail';
import {formatWeeklyReport, runWeeklyReports, weeklyNumbers} from '../report/weekly';
import {createShareLink, getShareToken, resolveShareToken, revokeShareLink} from '../share';
import {setReportFrequency, setReportSetting} from '../sites';

import type {Fetcher} from '../report/channels';
import type {MailMessage, Mailer} from '../report/mail';
import type {Db} from '@/db';

const NOW = new Date('2026-12-17T03:00:00Z'); // 목요일 12:00 KST
/** 예약 실행은 매일 09:00 에 돌고, 처음 받는 사이트는 주기 첫날(주간 = 월요일)에 보낸다 */
const MONDAY = new Date('2026-12-21T00:30:00Z'); // 월요일 09:30 KST
const SLACK = 'https://hooks.slack.com/services/T000/B000/abcdefghijklmnop';
const TG_TOKEN = '123456789:TEST_ONLY_fake_bot_token_0000000000';

describe('CSV', () => {
  it('쉼표·따옴표·줄바꿈은 감싸고, 수식으로 시작하면 앞에 따옴표', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('-3')).toBe("'-3");
    expect(csvCell(12)).toBe('12');
    expect(csvCell(null)).toBe('');
  });

  it('엑셀용 BOM 과 CRLF', () => {
    const body = toCsv(['이름', '클릭'], [['1편', 3]]);
    expect(body.startsWith('﻿이름,클릭\r\n1편,3\r\n')).toBe(true);
  });
});

describe('리포트 채널 형식', () => {
  it('Slack 은 hooks.slack.com 웹훅만, 텔레그램은 토큰·채팅 ID 형식', () => {
    expect(reportSettingSchema.safeParse({channel: 'slack', webhookUrl: SLACK}).success).toBe(true);
    expect(
      reportSettingSchema.safeParse({channel: 'slack', webhookUrl: 'https://evil.test/hook'})
        .success
    ).toBe(false);
    expect(
      reportSettingSchema.safeParse({channel: 'telegram', botToken: TG_TOKEN, chatId: '-100123'})
        .success
    ).toBe(true);
    expect(
      reportSettingSchema.safeParse({channel: 'telegram', botToken: 'nope', chatId: '1'}).success
    ).toBe(false);
  });

  it('화면 설명엔 비밀 값 끝 4자리만', () => {
    const text = describeSetting({channel: 'slack', webhookUrl: SLACK});
    expect(text).toBe('Slack 웹훅 …mnop');
    expect(text).not.toContain('T000');
  });

  it('보내는 주소·본문: Slack 은 웹훅에 {text}, 텔레그램은 API 에 chat_id', async () => {
    const calls: Array<{url: string; body: unknown}> = [];
    const fake: Fetcher = async (url, init) => {
      calls.push({url, body: JSON.parse(String(init.body))});
      return new Response('ok', {status: 200});
    };
    await sendReport({channel: 'slack', webhookUrl: SLACK}, '안녕', {fetcher: fake});
    await sendReport({channel: 'telegram', botToken: TG_TOKEN, chatId: '-100123'}, '안녕', {
      fetcher: fake,
    });
    expect(calls[0]).toEqual({url: SLACK, body: {text: '안녕'}});
    expect(calls[1]?.url).toBe(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`);
    expect(calls[1]?.body).toMatchObject({chat_id: '-100123', text: '안녕'});
  });

  it('받는 쪽이 거절하면 상태 코드만 알려 준다(응답 본문은 옮기지 않음)', async () => {
    const fake: Fetcher = async () => new Response(`bad token ${TG_TOKEN}`, {status: 401});
    const result = await sendReport({channel: 'telegram', botToken: TG_TOKEN, chatId: '1'}, 'x', {
      fetcher: fake,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('401');
      expect(result.error).not.toContain(TG_TOKEN);
    }
  });

  it('메일: 첫 줄은 제목, 나머지는 본문. 받는 주소는 넘겨준 로그인 메일', async () => {
    const sent: MailMessage[] = [];
    const mailer: Mailer = async (message) => {
      sent.push(message);
    };
    const result = await sendReport({channel: 'email'}, '제목 줄\n\n본문 1\n본문 2', {
      mailer,
      recipient: 'member@example.com',
    });
    expect(result).toEqual({ok: true});
    expect(sent).toHaveLength(1);
    expect(sent[0]?.subject).toBe('제목 줄');
    expect(sent[0]?.text).toBe('본문 1\n본문 2');
    expect(sent[0]?.to).toBe('member@example.com');
  });

  it('메일: 서버 설정이 없거나, 받을 수 없는 주소(.invalid 등)면 보내지 않는다', async () => {
    const mailer = vi.fn<Mailer>(async () => {});
    const noSmtp = await sendReport({channel: 'email'}, 'x', {
      mailer: null,
      recipient: 'member@example.com',
    });
    expect(noSmtp).toMatchObject({ok: false, error: expect.stringContaining('SMTP')});
    const adminOnly = await sendReport({channel: 'email'}, 'x', {
      mailer,
      recipient: 'admin@admin.invalid',
    });
    expect(adminOnly.ok).toBe(false);
    expect(mailer).not.toHaveBeenCalled();
    expect(deliverableAddress('a@b.test')).toBeNull();
    expect(deliverableAddress(' member@example.com ')).toBe('member@example.com');
  });

  it('메일: SMTP 오류 문구(계정이 섞일 수 있음)는 화면에 옮기지 않는다', async () => {
    const mailer: Mailer = async () => {
      throw new Error('Invalid login: smtps://user:hunter2@smtp.example.com');
    };
    const result = await sendReport({channel: 'email'}, 'x', {
      mailer,
      recipient: 'member@example.com',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).not.toContain('hunter2');
  });

  it('메일: 실제 nodemailer 로 메시지를 만든다 (JSON 전송 — 밖으로 안 나감)', async () => {
    const transport = nodemailer.createTransport({jsonTransport: true});
    const built: Array<{
      from: {address: string};
      to: Array<{address: string}>;
      subject: string;
      text: string;
    }> = [];
    const mailer = createMailer(
      {
        sendMail: async (message) => {
          const info = await transport.sendMail(message);
          built.push(JSON.parse(String(info.message)));
          return info;
        },
      },
      'Tracker <report@example.com>'
    );
    await mailer({to: 'member@example.com', subject: '주간 리포트', text: '본문'});
    expect(built[0]?.from.address).toBe('report@example.com');
    expect(built[0]?.to.map((t) => t.address)).toEqual(['member@example.com']);
    expect(built[0]?.subject).toBe('주간 리포트');
    expect(built[0]?.text).toBe('본문');
  });

  it('메일: SMTP 서버가 답하지 않으면 시간 초과로 실패', async () => {
    const mailer = createMailer({sendMail: () => new Promise(() => {})}, 'r@example.com', 20);
    await expect(mailer({to: 'member@example.com', subject: 's', text: 't'})).rejects.toThrow(
      '시간 초과'
    );
  });

  it('메일 채널은 저장할 값이 없다 (주소는 보낼 때 읽음)', () => {
    expect(reportSettingSchema.parse({channel: 'email'})).toEqual({channel: 'email'});
    expect(toStoredConfig({channel: 'email'})).toEqual({});
    expect(parseStoredSetting('email', {})).toEqual({channel: 'email'});
    expect(describeSetting({channel: 'email'}, 'member@example.com')).toBe(
      '메일 member@example.com'
    );
  });
});

describe('DB 기능', () => {
  let db: Db;
  let close: () => Promise<void>;
  let siteId: string;
  let campaignId: string;
  let linkId: string;

  beforeEach(async () => {
    ({db, close} = await createTestDb());
    const site = await seedUser(db);
    siteId = site.id;
    const [preset] = await db.select().from(utmPresets).where(eq(utmPresets.siteId, siteId));
    const created = await createCampaignWithLinks(db, siteId, {
      name: '1편',
      destination: 'https://shop.test/',
      presetIds: [preset!.id],
    });
    if (!created.ok) throw new Error('campaign');
    campaignId = created.campaignId;
    const [link] = await db.select().from(links).where(eq(links.campaignId, campaignId));
    linkId = link!.id;
  });
  afterEach(async () => {
    await close();
  });

  describe('그래프 메모', () => {
    it('내 캠페인에만 달리고, 남의 사이트는 지우지 못한다', async () => {
      const added = await addChartNote(db, siteId, {campaignId, day: '2026-12-15', text: '릴스'});
      expect(added.ok).toBe(true);
      const other = await seedUser(db, 'user-2');
      expect(
        await addChartNote(db, other.id, {campaignId, day: '2026-12-15', text: '침범'})
      ).toEqual({ok: false, reason: 'not-found'});
      const [note] = await listChartNotes(db, siteId, campaignId);
      expect(await removeChartNote(db, other.id, note!.id)).toBe(false);
      expect(await removeChartNote(db, siteId, note!.id)).toBe(true);
      expect(await listChartNotes(db, siteId, campaignId)).toEqual([]);
    });
  });

  describe('공유 링크', () => {
    it('만들면 열리고, 새로 만들면 이전 토큰은 끊기고, 끊으면 null', async () => {
      const first = await createShareLink(db, siteId, campaignId);
      expect(first).toMatch(/^[A-Za-z0-9_-]{32}$/);
      expect(await resolveShareToken(db, first!)).toEqual({siteId, campaignId});

      const second = await createShareLink(db, siteId, campaignId);
      expect(second).not.toBe(first);
      expect(await resolveShareToken(db, first!)).toBeNull();
      expect(await getShareToken(db, siteId, campaignId)).toBe(second);

      await revokeShareLink(db, siteId, campaignId);
      expect(await resolveShareToken(db, second!)).toBeNull();
    });

    it('남의 캠페인은 공유 못 하고, 주인이 정지되면 열리지 않는다', async () => {
      const other = await seedUser(db, 'user-2');
      expect(await createShareLink(db, other.id, campaignId)).toBeNull();
      const token = await createShareLink(db, siteId, campaignId);
      await db.update(user).set({status: 'suspended'}).where(eq(user.id, 'user-1'));
      expect(await resolveShareToken(db, token!)).toBeNull();
      expect(await resolveShareToken(db, 'not-a-token')).toBeNull();
    });
  });

  describe('주간 리포트', () => {
    async function click(at: Date, isBot = false) {
      await db.insert(clicks).values({
        linkId,
        occurredAt: at,
        clickId: crypto.randomUUID(),
        visitorHash: 'h',
        isBot,
        isUnique: true,
        device: 'mobile',
      });
    }

    it('지난 7일(어제까지)만, 봇 제외', async () => {
      await click(new Date('2026-12-16T05:00:00Z')); // 어제 → 포함
      await click(new Date('2026-12-10T05:00:00Z')); // 7일 전(12/10) → 포함
      await click(new Date('2026-12-16T06:00:00Z'), true); // 봇 → 제외
      await click(new Date('2026-12-17T01:00:00Z')); // 오늘 → 제외
      const numbers = await weeklyNumbers(db, siteId, NOW);
      expect(numbers).toMatchObject({from: '2026-12-10', to: '2026-12-16', clicks: 2});
      const text = formatWeeklyReport('내 사이트', numbers, 'https://t.example');
      expect(text).toContain('12/10 ~ 12/16');
      expect(text).toContain('• 1편 — 클릭 2 · 방문 0 · 전환 0');
      expect(text).toContain('관리 화면(주인만, 로그인 필요): https://t.example/campaigns');
      // 공유 링크가 없으면 만드는 곳을 알려 준다
      expect(text).toContain('캠페인 화면 → 공유');
      expect(text).not.toContain('/share/');
    });

    it('공유 링크를 만든 캠페인은 로그인 없이 보는 주소가 따로 실린다', async () => {
      await click(new Date('2026-12-16T05:00:00Z'));
      const token = await createShareLink(db, siteId, campaignId);
      const text = formatWeeklyReport(
        '내 사이트',
        await weeklyNumbers(db, siteId, NOW),
        'https://t.example'
      );
      expect(text).toContain('• 1편 — 클릭 1 · 방문 0 · 전환 0');
      expect(text).toContain(`로그인 없이 보기\n• 1편: https://t.example/share/${token}`);
      expect(text).not.toContain('캠페인 화면 → 공유');

      // 끊으면 다음 리포트에서 빠진다
      await revokeShareLink(db, siteId, campaignId);
      const after = formatWeeklyReport(
        '내 사이트',
        await weeklyNumbers(db, siteId, NOW),
        'https://t.example'
      );
      expect(after).not.toContain('/share/');
    });

    it('기간에 클릭·방문이 0이어도 공유 주소는 실린다 (26.12.18 일간 시험 발송에서 빠졌던 것)', async () => {
      const token = await createShareLink(db, siteId, campaignId);
      const text = formatWeeklyReport(
        '내 사이트',
        await weeklyNumbers(db, siteId, NOW, 'daily'),
        'https://t.example'
      );
      expect(text).toContain('어제는 클릭·방문이 없었습니다.');
      expect(text).not.toContain('이번 주');
      expect(text).toContain(`• 1편: https://t.example/share/${token}`);
    });

    it('예약 실행: 승인된 회원만, 같은 주에 두 번 안 보냄, 실패하면 시각을 안 남김', async () => {
      await setReportSetting(db, 'user-1', {channel: 'slack', webhookUrl: SLACK});
      await seedUser(db, 'user-2', 'pending');
      await setReportSetting(db, 'user-2', {channel: 'slack', webhookUrl: SLACK});
      const fake = vi.fn<Fetcher>(async () => new Response('ok'));

      expect(await runWeeklyReports(db, MONDAY, 'https://t.example', {fetcher: fake})).toEqual({
        sent: 1,
        failed: 0,
        skipped: 0,
      });
      expect(fake).toHaveBeenCalledTimes(1);
      expect(
        await runWeeklyReports(db, MONDAY, 'https://t.example', {fetcher: fake})
      ).toMatchObject({
        sent: 0,
        skipped: 1,
      });

      const failing: Fetcher = async () => new Response('no', {status: 500});
      await db.update(sites).set({reportLastSentAt: null}).where(eq(sites.id, siteId));
      expect(
        await runWeeklyReports(db, MONDAY, 'https://t.example', {fetcher: failing})
      ).toMatchObject({
        failed: 1,
      });
      const [row] = await db.select().from(sites).where(eq(sites.id, siteId));
      expect(row?.reportLastSentAt).toBeNull();
      expect(parseStoredSetting(row!.reportChannel, row!.reportConfig)).toEqual({
        channel: 'slack',
        webhookUrl: SLACK,
      });
    });

    it('예약 실행 메일: 사이트 주인의 로그인 메일로 보낸다', async () => {
      await setReportSetting(db, 'user-1', {channel: 'email'});
      const mailer = vi.fn<Mailer>(async () => {});
      expect(await runWeeklyReports(db, MONDAY, 'https://t.example', {mailer})).toMatchObject({
        sent: 1,
      });
      expect(mailer).toHaveBeenCalledTimes(1);
      expect(mailer.mock.calls[0]?.[0].to).toBe('user-1@example.com');
      expect(mailer.mock.calls[0]?.[0].subject).toContain('주간 리포트');
    });

    it('주기: 처음엔 주기 첫날까지 기다리고, 매일·매월은 그 기간 숫자를 보낸다', async () => {
      await setReportSetting(db, 'user-1', {channel: 'slack', webhookUrl: SLACK});
      const fake = vi.fn<Fetcher>(async () => new Response('ok'));
      // 목요일에 처음 저장한 주간 → 월요일까지 안 보냄
      expect(await runWeeklyReports(db, NOW, 'https://t.example', {fetcher: fake})).toMatchObject({
        sent: 0,
        skipped: 1,
      });

      // 매일로 바꾸면 그날 바로(매일은 날마다가 주기 첫날), 어제 하루 숫자
      await click(new Date('2026-12-16T05:00:00Z')); // 12/16(어제)
      await click(new Date('2026-12-15T05:00:00Z')); // 12/15 → 매일 리포트엔 빠짐
      await setReportFrequency(db, 'user-1', 'daily');
      expect(await runWeeklyReports(db, NOW, 'https://t.example', {fetcher: fake})).toMatchObject({
        sent: 1,
      });
      const body = String(fake.mock.calls[0]?.[1]?.body);
      expect(body).toContain('일간 리포트 · 12/16');
      expect(body).toContain('클릭 1');
      // 같은 날 다시 불려도 안 보냄
      expect(await runWeeklyReports(db, NOW, 'https://t.example', {fetcher: fake})).toMatchObject({
        sent: 0,
      });

      // 매월: 1월 1일 00:30 KST 에는 12월 한 달을 담는다 (이번 달 아직 안 보냈으므로 보냄)
      await setReportFrequency(db, 'user-1', 'monthly');
      const newYear = new Date('2026-12-31T15:30:00Z');
      expect(
        await runWeeklyReports(db, newYear, 'https://t.example', {fetcher: fake})
      ).toMatchObject({sent: 1});
      const monthly = String(fake.mock.calls.at(-1)?.[1]?.body);
      expect(monthly).toContain('월간 리포트 · 2026년 12월');
      expect(monthly).toContain('클릭 2');
    });
  });
});
