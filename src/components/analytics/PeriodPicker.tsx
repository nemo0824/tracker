'use client';

import {SegmentedControl} from '@nemo0824/ui';
import {usePathname, useRouter} from 'next/navigation';

/** 기간 버튼(7·30·90일). 주소의 ?days= 로 서버가 다시 집계한다 */
export function PeriodPicker({value}: {value: number}) {
  const router = useRouter();
  const pathname = usePathname();
  return (
    <SegmentedControl
      aria-label="기간"
      size="sm"
      value={String(value)}
      data={[
        {label: '최근 7일', value: '7'},
        {label: '30일', value: '30'},
        {label: '90일', value: '90'},
      ]}
      onChange={(next) => router.push(`${pathname}?days=${next}`)}
    />
  );
}
