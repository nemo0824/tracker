'use client';

import {Button, EmptyState} from '@nemo0824/ui';
import {TriangleAlertIcon} from 'lucide-react';

/** 화면을 그리다 실패했을 때. 다시 시도하면 같은 화면을 다시 불러온다 */
export default function AppError({reset}: {error: Error & {digest?: string}; reset: () => void}) {
  return (
    <EmptyState
      icon={<TriangleAlertIcon className="size-10" />}
      title="화면을 불러오지 못했습니다"
      titleAs="h1"
      description="잠시 뒤 다시 시도해 주세요. 계속되면 로그아웃 후 다시 로그인해 보세요."
      action={<Button onClick={reset}>다시 시도</Button>}
    />
  );
}
