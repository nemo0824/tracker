import {create} from 'zustand';
import {devtools, persist} from 'zustand/middleware';

/**
 * 앱 전역 상태 관리 스토어
 *
 * Zustand를 사용한 상태 관리 예시:
 * - TypeScript 타입 정의
 * - devtools 미들웨어 (Redux DevTools 연동)
 * - persist 미들웨어 (localStorage 자동 저장)
 */
interface AppState {
  // 상태 정의
  count: number;
  // 액션 정의
  increment: () => void;
  decrement: () => void;
  reset: () => void;
}

export const useAppStore = create<AppState>()(
  devtools(
    persist(
      (set) => ({
        count: 0,
        increment: () => set((state) => ({count: state.count + 1})),
        decrement: () => set((state) => ({count: state.count - 1})),
        reset: () => set({count: 0}),
      }),
      {
        name: 'app-storage',
      }
    )
  )
);
