import {create} from 'zustand';
import {devtools, persist} from 'zustand/middleware';

interface PreferencesState {
  emailNotification: boolean;
  pushNotification: boolean;
  setEmailNotification: (enabled: boolean) => void;
  setPushNotification: (enabled: boolean) => void;
}

/**
 * 사용자 환경설정(클라이언트 전역 상태). 서버에서 받아 오는 데이터는 여기 두지 않고 TanStack Query 로 다룬다.
 * - persist: localStorage 에 저장해 새로고침해도 유지
 * - devtools: Redux DevTools 확장에서 변경 이력 확인
 * - skipHydration: 서버 렌더링 결과(기본값)와 첫 클라이언트 렌더가 어긋나지 않도록, 저장값은
 *   화면이 붙은 뒤 StoreHydration 이 불러온다
 */
export const usePreferencesStore = create<PreferencesState>()(
  devtools(
    persist(
      (set) => ({
        emailNotification: true,
        pushNotification: false,
        setEmailNotification: (enabled) => set({emailNotification: enabled}),
        setPushNotification: (enabled) => set({pushNotification: enabled}),
      }),
      {name: 'app-preferences', skipHydration: true}
    ),
    {name: 'preferences'}
  )
);
