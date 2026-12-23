/**
 * 화면에서 부르는 서버 액션 모음. 기능별 파일에 나눠 두고 화면은 여기서만 가져온다.
 * 모두 로그인 필수 + 입력 검증(zod) + 내 사이트 범위.
 * 실패는 throw 대신 {ok:false, error} 로 돌려 화면이 메시지를 보여 준다
 */
export {setMemberStatusAction, rotateMemberKeyAction} from './admin';
export {
  createCampaignAction,
  updateCampaignNoteAction,
  renameCampaignAction,
  setCampaignArchivedAction,
  addCampaignChannelsAction,
} from './campaigns';
export {addChartNoteAction, removeChartNoteAction} from './chartNotes';
export {updateLinkDestinationAction, setLinkArchivedAction} from './links';
export {
  saveReportSettingAction,
  clearReportSettingAction,
  setReportFrequencyAction,
  sendTestReportAction,
} from './report';
export {createShareLinkAction, revokeShareLinkAction} from './share';
export {
  updateSiteAction,
  setConversionEventsAction,
  addPresetAction,
  removePresetAction,
} from './site';
export {setTeamDomainAction, changeTeamMemberAction} from './team';

export type {ActionResult} from './shared';
