/**
 * 서버 액션 권한 관문 검사: actions/ 폴더의 모든 export 액션이 첫머리에서 역할(requireRole) 또는
 * 슈퍼어드민(requireSuperAdmin)을 확인하는지 본다. 새 액션을 관문 없이 추가하면 이 테스트가 깨진다.
 * 폴더를 통째로 읽으므로 새 파일을 만들어도 자동으로 검사 대상이 된다
 */
import {readFileSync, readdirSync} from 'node:fs';
import path from 'node:path';
import {describe, expect, it} from 'vitest';

const actionsDir = path.resolve(__dirname, '../actions');
const source = readdirSync(actionsDir)
  .filter((file) => file.endsWith('.ts'))
  .map((file) => readFileSync(path.join(actionsDir, file), 'utf8'))
  .join('\n');

/** 액션 이름 → 본문 (다음 export 전까지) */
function actionBodies(): Map<string, string> {
  const bodies = new Map<string, string>();
  const parts = source.split(/^export async function /m).slice(1);
  for (const part of parts) {
    const name = part.slice(0, part.indexOf('('));
    bodies.set(name, part);
  }
  return bodies;
}

/** 역할별로 기대하는 관문 (보기 팀원이 바꿀 수 있는 액션은 없다) */
const EXPECTED: Record<string, string> = {
  createCampaignAction: "requireRole('editor')",
  updateLinkDestinationAction: "requireRole('editor')",
  setLinkArchivedAction: "requireRole('editor')",
  updateCampaignNoteAction: "requireRole('editor')",
  renameCampaignAction: "requireRole('editor')",
  setCampaignArchivedAction: "requireRole('editor')",
  addCampaignChannelsAction: "requireRole('editor')",
  addChartNoteAction: "requireRole('editor')",
  removeChartNoteAction: "requireRole('editor')",
  createShareLinkAction: "requireRole('editor')",
  revokeShareLinkAction: "requireRole('editor')",
  updateSiteAction: "requireRole('owner')",
  setConversionEventsAction: "requireRole('owner')",
  saveReportSettingAction: "requireRole('owner')",
  clearReportSettingAction: "requireRole('owner')",
  setReportFrequencyAction: "requireRole('owner')",
  sendTestReportAction: "requireRole('owner')",
  addPresetAction: "requireRole('owner')",
  removePresetAction: "requireRole('owner')",
  setTeamDomainAction: "requireRole('owner')",
  changeTeamMemberAction: "requireRole('owner')",
  setMemberStatusAction: 'requireSuperAdmin()',
  rotateMemberKeyAction: 'requireSuperAdmin()',
};

describe('서버 액션 권한 관문', () => {
  it('모든 액션이 표에 있고, 표의 관문을 거친다', () => {
    const bodies = actionBodies();
    expect([...bodies.keys()].sort()).toEqual(Object.keys(EXPECTED).sort());
    for (const [name, guard] of Object.entries(EXPECTED)) {
      expect(bodies.get(name), name).toContain(guard);
    }
  });

  it('로그인 사용자 그대로(requireSite)를 쓰는 액션은 없다', () => {
    expect(source).not.toMatch(/requireSite\(/);
  });
});
