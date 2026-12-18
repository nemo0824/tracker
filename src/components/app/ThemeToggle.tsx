'use client';

import {ActionIcon, useTheme} from '@nemo0824/ui';
import {MoonIcon, SunIcon} from 'lucide-react';

/** 라이트 ↔ 다크 전환. 고른 값은 브라우저에 저장되고, 처음엔 OS 설정을 따른다 */
export function ThemeToggle() {
  const {isDark, toggleTheme, mounted} = useTheme();
  // 서버는 테마를 모른다 → 마운트 전엔 서버와 같은 값(라이트 기준)으로 그려야 하이드레이션이 어긋나지 않는다
  const dark = mounted && isDark;
  return (
    <ActionIcon
      variant="subtle"
      color="gray"
      onClick={toggleTheme}
      aria-label={dark ? '라이트 모드로 전환' : '다크 모드로 전환'}
      // 저장된 테마를 읽기 전에는 아이콘이 틀릴 수 있어 누르지 못하게 한다
      disabled={!mounted}
    >
      {dark ? <SunIcon /> : <MoonIcon />}
    </ActionIcon>
  );
}
