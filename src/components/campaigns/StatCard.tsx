import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '@nemo0824/ui';

import {formatNumber} from '@/lib/format';

/** 숫자 하나를 크게 보여 주는 카드 (서버 컴포넌트) */
export function StatCard({label, value, hint}: {label: string; value: number; hint?: string}) {
  return (
    <Card className="gap-nemo-2 py-nemo-5">
      <CardHeader className="px-nemo-5">
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-heading-h3 tabular-nums">{formatNumber(value)}</CardTitle>
      </CardHeader>
      {hint ? (
        <CardContent className="text-label-xs text-text-dimmed px-nemo-5">{hint}</CardContent>
      ) : null}
    </Card>
  );
}
