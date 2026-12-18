'use client';

import {useEffect} from 'react';

import {usePreferencesStore} from '@/stores';

/** 화면이 붙은 뒤 localStorage 에 저장된 전역 상태를 불러온다(usePreferencesStore 의 skipHydration 참고) */
export function StoreHydration() {
  useEffect(() => {
    void usePreferencesStore.persist.rehydrate();
  }, []);
  return null;
}
