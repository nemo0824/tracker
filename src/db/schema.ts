/**
 * DB 테이블 정의 (Drizzle, PostgreSQL).
 * - 시각은 전부 timestamptz(UTC 저장), 화면에서 한국 시간으로 바꾼다
 * - 바꾼 뒤에는 `pnpm db:generate` 로 마이그레이션 파일을 만든다
 */
import {sql} from 'drizzle-orm';
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const createdAt = () => timestamp('created_at', {withTimezone: true}).notNull().defaultNow();
const updatedAt = () =>
  timestamp('updated_at', {withTimezone: true})
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());

/* ───────────── 로그인 (better-auth 표준 테이블) ───────────── */

export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  /**
   * 회원 상태. 가입하면 pending → 슈퍼어드민이 active 로 승인해야 링크·키를 쓴다.
   * suspended 면 로그인 세션이 지워지고 그 사람의 짧은 링크도 이동을 멈춘다 (src/server/members.ts)
   */
  status: text('status', {enum: ['pending', 'active', 'suspended']})
    .notNull()
    .default('pending'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const session = pgTable(
  'session',
  {
    id: text('id').primaryKey(),
    expiresAt: timestamp('expires_at', {withTimezone: true}).notNull(),
    token: text('token').notNull().unique(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, {onDelete: 'cascade'}),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('session_user_idx').on(t.userId)]
);

export const account = pgTable(
  'account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, {onDelete: 'cascade'}),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', {withTimezone: true}),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', {withTimezone: true}),
    scope: text('scope'),
    password: text('password'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('account_user_idx').on(t.userId)]
);

export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', {withTimezone: true}).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/* ───────────── 사이트·링크 (1단계) ───────────── */

/** 측정하는 사이트. 가입하면 1개가 자동으로 생긴다 */
export const sites = pgTable(
  'sites',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ownerId: text('owner_id')
      .notNull()
      .references(() => user.id, {onDelete: 'cascade'}),
    name: text('name').notNull(),
    /** SDK 수집을 허용할 도메인 (예: example.com). 비어 있으면 수집을 받지 않는다 */
    domain: text('domain'),
    /** SDK 가 본문에 담아 보내는 키 */
    apiKey: text('api_key').notNull().unique(),
    /** 링크를 만들 때 미리 채워 둘 목적지 */
    defaultDestination: text('default_destination'),
    /**
     * "전환"으로 셀 사용자 지정 이벤트 이름 (예: 문의, 신청). 설정에서 지정한 것만 센다 [결정 26.12.17].
     * 방문에 전환 여부를 저장하지 않고 읽을 때 계산한다 → 목록을 바꾸면 과거 숫자도 새 기준으로 다시 계산된다
     */
    conversionEvents: text('conversion_events')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    /**
     * 정기 리포트 받을 곳. 'slack' = Incoming Webhook 주소, 'telegram' = 봇 토큰 + 채팅 ID.
     * 값은 회원이 자기 워크스페이스·봇에서 만들어 넣는다(서버 공용 키 없음). 형식은 server/report/channels.ts 가 검사
     */
    reportChannel: text('report_channel'),
    reportConfig: jsonb('report_config'),
    reportLastSentAt: timestamp('report_last_sent_at', {withTimezone: true}),
    /** 정기 리포트 주기 'daily' | 'weekly' | 'monthly' (server/report/period.ts). 받을 곳을 꺼도 남겨 둔다 */
    reportFrequency: text('report_frequency').notNull().default('weekly'),
    /**
     * 팀 도메인 (예: example.com). 이 회사 구글 계정으로 로그인한 사람은 이 사이트의 '보기' 팀원이 된다.
     * 주인 자신의 구글 계정 회사 도메인(hd)으로만 정할 수 있다 → 남의 회사 도메인을 가로챌 수 없다 (server/team.ts)
     */
    teamDomain: text('team_domain').unique(),
    createdAt: createdAt(),
  },
  (t) => [index('sites_owner_idx').on(t.ownerId)]
);

/**
 * 사이트 팀원과 역할. owner = 사이트 주인(sites.owner_id 와 같다), editor = 캠페인·링크 수정,
 * viewer = 보기만, removed = 내보낸 팀원 (도메인으로 다시 자동 참여하지 않게 남겨 둔다)
 */
export const siteMembers = pgTable(
  'site_members',
  {
    siteId: uuid('site_id')
      .notNull()
      .references(() => sites.id, {onDelete: 'cascade'}),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, {onDelete: 'cascade'}),
    role: text('role', {enum: ['owner', 'editor', 'viewer', 'removed']}).notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({columns: [t.siteId, t.userId]}), index('site_members_user_idx').on(t.userId)]
);

/** 채널별 UTM 꼬리표 묶음. 링크를 만들 때 체크만 하면 된다 */
export const utmPresets = pgTable(
  'utm_presets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    siteId: uuid('site_id')
      .notNull()
      .references(() => sites.id, {onDelete: 'cascade'}),
    /** 화면에 보이는 채널 이름 (예: 인스타그램) */
    label: text('label').notNull(),
    /** utm_source (예: instagram) */
    source: text('source').notNull(),
    /** utm_medium (예: social) */
    medium: text('medium').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('utm_presets_site_source_medium_uq').on(t.siteId, t.source, t.medium)]
);

/** 홍보물 하나. 채널별 링크가 여기에 딸린다 */
export const campaigns = pgTable(
  'campaigns',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    siteId: uuid('site_id')
      .notNull()
      .references(() => sites.id, {onDelete: 'cascade'}),
    name: text('name').notNull(),
    /** utm_campaign 값 */
    slug: text('slug').notNull(),
    note: text('note'),
    /** 보관(숨김) 시각. 지우지 않는다 — 이미 뿌린 링크는 보관해도 계속 이동한다 */
    archivedAt: timestamp('archived_at', {withTimezone: true}),
    createdAt: createdAt(),
  },
  (t) => [index('campaigns_site_created_idx').on(t.siteId, t.createdAt)]
);

/** 짧은 링크. 보관해도 리다이렉트는 계속된다 (이미 뿌린 링크 보호) */
export const links = pgTable(
  'links',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    siteId: uuid('site_id')
      .notNull()
      .references(() => sites.id, {onDelete: 'cascade'}),
    campaignId: uuid('campaign_id')
      .notNull()
      .references(() => campaigns.id, {onDelete: 'cascade'}),
    code: text('code').notNull().unique(),
    /** 화면에 보이는 채널 이름 */
    channel: text('channel').notNull(),
    destinationUrl: text('destination_url').notNull(),
    utmSource: text('utm_source').notNull(),
    utmMedium: text('utm_medium').notNull(),
    utmCampaign: text('utm_campaign').notNull(),
    utmContent: text('utm_content'),
    utmTerm: text('utm_term'),
    archivedAt: timestamp('archived_at', {withTimezone: true}),
    createdAt: createdAt(),
  },
  (t) => [index('links_campaign_idx').on(t.campaignId), index('links_site_idx').on(t.siteId)]
);

/** 짧은 링크를 누른 기록. IP 원문은 없고 해시만 있다 */
export const clicks = pgTable(
  'clicks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    linkId: uuid('link_id')
      .notNull()
      .references(() => links.id, {onDelete: 'cascade'}),
    occurredAt: timestamp('occurred_at', {withTimezone: true}).notNull().defaultNow(),
    /** 목적지에 tk_cid 로 붙여 보내는 값. SDK 가 읽어 방문과 연결한다 */
    clickId: text('click_id').notNull().unique(),
    /** sha256(소금 + 날짜 + IP + User-Agent) */
    visitorHash: text('visitor_hash').notNull(),
    isBot: boolean('is_bot').notNull(),
    /** 같은 기기가 10분 안에 다시 누른 것이 아니면 true */
    isUnique: boolean('is_unique').notNull(),
    country: text('country'),
    device: text('device').notNull(),
    inApp: text('in_app'),
  },
  (t) => [
    index('clicks_link_time_idx').on(t.linkId, t.occurredAt),
    index('clicks_link_visitor_time_idx').on(t.linkId, t.visitorHash, t.occurredAt),
  ]
);

/* ───────────── 수집 (2단계에서 /api/collect 가 채운다. 필드는 tracker-sdk contract.ts 기준) ───────────── */

/** 사람(브라우저). uid 는 SDK 의 tk_uid */
export const visitors = pgTable(
  'visitors',
  {
    siteId: uuid('site_id')
      .notNull()
      .references(() => sites.id, {onDelete: 'cascade'}),
    uid: uuid('uid').notNull(),
    firstSeenAt: timestamp('first_seen_at', {withTimezone: true}).notNull(),
    /** 저장이 막힌 브라우저의 임시 ID 면 false → 신규 방문자로 세지 않는다 */
    idPersistent: boolean('id_persistent').notNull(),
    firstTouch: jsonb('first_touch'),
    country: text('country'),
    device: text('device'),
    os: text('os'),
    browser: text('browser'),
    language: text('language'),
  },
  (t) => [primaryKey({columns: [t.siteId, t.uid]})]
);

/** 방문(세션). id 는 SDK 가 만든 UUID. 시작 시각·유입은 처음 값만 남긴다 */
export const visits = pgTable(
  'visits',
  {
    id: uuid('id').primaryKey(),
    siteId: uuid('site_id')
      .notNull()
      .references(() => sites.id, {onDelete: 'cascade'}),
    uid: uuid('uid').notNull(),
    startedAt: timestamp('started_at', {withTimezone: true}).notNull(),
    lastActivityAt: timestamp('last_activity_at', {withTimezone: true}).notNull(),
    source: text('source'),
    medium: text('medium'),
    campaign: text('campaign'),
    content: text('content'),
    term: text('term'),
    referrerHost: text('referrer_host'),
    landingPath: text('landing_path'),
    /** tk_cid 로 이어진 클릭 */
    clickId: text('click_id'),
    linkId: uuid('link_id').references(() => links.id, {onDelete: 'set null'}),
    inApp: text('in_app'),
    pageviews: integer('pageviews').notNull().default(0),
    engagementMs: bigint('engagement_ms', {mode: 'number'}).notNull().default(0),
    engaged: boolean('engaged').notNull().default(false),
  },
  (t) => [
    index('visits_site_started_idx').on(t.siteId, t.startedAt),
    // 재방문 판정·보관 기간 정리가 "이 사람의 다른 방문"을 찾을 때
    index('visits_site_uid_started_idx').on(t.siteId, t.uid, t.startedAt),
    index('visits_site_campaign_idx').on(t.siteId, t.campaign),
    index('visits_link_idx').on(t.linkId),
  ]
);

/** 페이지 조회·이벤트·체류·계정 연결. event_id 로 중복을 막는다 */
export const events = pgTable(
  'events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    eventId: uuid('event_id').notNull().unique(),
    siteId: uuid('site_id')
      .notNull()
      .references(() => sites.id, {onDelete: 'cascade'}),
    visitId: uuid('visit_id').notNull(),
    uid: uuid('uid').notNull(),
    type: text('type').notNull(),
    name: text('name'),
    path: text('path').notNull(),
    props: jsonb('props'),
    engagementMs: integer('engagement_ms'),
    scrollDepth: integer('scroll_depth'),
    occurredAt: timestamp('occurred_at', {withTimezone: true}).notNull(),
  },
  (t) => [
    index('events_site_type_time_idx').on(t.siteId, t.type, t.occurredAt),
    index('events_visit_idx').on(t.visitId),
  ]
);

/** identify 로 묶인 방문자 ↔ 계정 (유입 → 테스트 계정 연결) */
export const accountLinks = pgTable(
  'account_links',
  {
    siteId: uuid('site_id')
      .notNull()
      .references(() => sites.id, {onDelete: 'cascade'}),
    uid: uuid('uid').notNull(),
    accountId: text('account_id').notNull(),
    firstVisitId: uuid('first_visit_id'),
    linkedAt: timestamp('linked_at', {withTimezone: true}).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({columns: [t.siteId, t.uid, t.accountId]}),
    index('account_links_account_idx').on(t.siteId, t.accountId),
  ]
);

/** 그래프 메모: 캠페인 차트의 날짜에 다는 한 줄 (예: "1편 게시"). day 는 한국 날짜 'YYYY-MM-DD' */
export const chartNotes = pgTable(
  'chart_notes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    siteId: uuid('site_id')
      .notNull()
      .references(() => sites.id, {onDelete: 'cascade'}),
    campaignId: uuid('campaign_id')
      .notNull()
      .references(() => campaigns.id, {onDelete: 'cascade'}),
    day: text('day').notNull(),
    text: text('text').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('chart_notes_campaign_day_idx').on(t.campaignId, t.day)]
);

/**
 * 공유 링크: 로그인 없이 캠페인 리포트를 읽는 주소(/share/토큰). 캠페인당 1개.
 * 끊으면 행을 지운다 → 그 주소는 바로 404. 새로 만들면 다른 토큰
 */
export const shareLinks = pgTable('share_links', {
  token: text('token').primaryKey(),
  siteId: uuid('site_id')
    .notNull()
    .references(() => sites.id, {onDelete: 'cascade'}),
  campaignId: uuid('campaign_id')
    .notNull()
    .unique()
    .references(() => campaigns.id, {onDelete: 'cascade'}),
  createdAt: createdAt(),
});
