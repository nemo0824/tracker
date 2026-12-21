/**
 * deploy/health-check.sh 의 서버 밖 백업 검사.
 * 임시 폴더에 가짜 백업 파일·표시(.remote-ok)를 만들고 수정 시각을 바꿔 가며 돌린다.
 * 알림 채널 환경변수는 비워서 실제로 보내지 않는다 (알림 문장은 표준출력으로만 확인)
 */
import {execFileSync} from 'node:child_process';
import {mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {afterEach, beforeEach, describe, expect, it} from 'vitest';

const SCRIPT = path.resolve(__dirname, '../../../deploy/health-check.sh');
const HOUR = 3600;

let root: string;
let backupDir: string;
let stateDir: string;

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'health-'));
  backupDir = path.join(root, 'backups');
  stateDir = path.join(root, 'state');
  mkdirSync(backupDir);
  mkdirSync(stateDir);
  // 서버 안 백업은 방금 만든 것 (이 검사는 통과)
  writeFileSync(path.join(backupDir, 'tracker-20261221T000000Z.dump'), '');
  // 설치 직후 유예가 끝난 상태로 (처음 검사한 지 30시간)
  writeFileSync(path.join(stateDir, 'since'), String(Math.floor(Date.now() / 1000) - 30 * HOUR));
});

afterEach(() => {
  rmSync(root, {recursive: true, force: true});
});

function run(extra: Record<string, string>): string {
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: 'test',
    PATH: process.env.PATH ?? '',
    BACKUP_DIR: backupDir,
    STATE_DIR: stateDir,
    // 앱 검사는 닿지 않는 주소 → 「앱」 장애는 함께 나오지만 여기서는 offsite 만 본다
    HEALTH_URL: 'http://127.0.0.1:9/api/health',
    DISK_ALERT_PERCENT: '101',
    ...extra,
  };
  return execFileSync('bash', [SCRIPT], {env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
}

function touchAgo(file: string, hours: number) {
  writeFileSync(file, '');
  const t = Date.now() / 1000 - hours * HOUR;
  utimesSync(file, t, t);
}

describe('health-check.sh 서버 밖 백업', () => {
  it('BACKUP_REMOTE 가 비어 있으면 서버 밖 검사를 하지 않는다', () => {
    expect(run({})).not.toContain('서버 밖 백업');
  });

  it('설정돼 있는데 한 번도 성공하지 않았으면 장애', () => {
    expect(run({BACKUP_REMOTE: 'gdrive:tracker-backup'})).toContain(
      '서버 밖 백업이 한 번도 성공하지 않았습니다'
    );
  });

  it('마지막 성공이 26시간 넘게 지났으면 장애', () => {
    touchAgo(path.join(backupDir, '.remote-ok'), 30);
    expect(run({BACKUP_REMOTE: 'gdrive:tracker-backup'})).toContain(
      '서버 밖 백업이 30시간 전이 마지막입니다'
    );
  });

  it('최근에 성공했으면 장애가 아니다', () => {
    touchAgo(path.join(backupDir, '.remote-ok'), 1);
    expect(run({BACKUP_REMOTE: 'gdrive:tracker-backup'})).not.toContain('서버 밖 백업');
  });
});
