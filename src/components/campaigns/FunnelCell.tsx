import {formatNumber} from '@/lib/format';

/**
 * 캠페인 한 줄의 "클릭 → 방문 → 전환" 깔때기.
 * 사이트에 SDK 가 한 번도 수집을 보낸 적 없으면 방문·전환은 null → "—" (0 과 구분: 설치 전인지, 정말 0인지)
 */
export function FunnelCell({
  clicks,
  visits,
  conversions,
}: {
  clicks: number;
  visits: number | null;
  conversions: number | null;
}) {
  const steps: Array<{label: string; value: number | null}> = [
    {label: '클릭', value: clicks},
    {label: '방문', value: visits},
    {label: '전환', value: conversions},
  ];
  const max = Math.max(clicks, 1);
  const summary = steps
    .map((s) => `${s.label} ${s.value === null ? 'SDK 설치 전' : formatNumber(s.value)}`)
    .join(', ');

  return (
    <div className="gap-nemo-3 flex min-w-48 items-end" role="img" aria-label={summary}>
      {steps.map((step) => (
        <div key={step.label} className="gap-nemo-1 flex flex-1 flex-col">
          <span className="text-label-xs text-text-dimmed">{step.label}</span>
          <div className="bg-background-gray-light h-1.5 w-full overflow-hidden rounded-sm">
            {step.value === null ? null : (
              <div
                className="bg-chart-1 h-full rounded-sm"
                style={{width: `${step.value > 0 ? Math.max(6, (step.value / max) * 100) : 0}%`}}
              />
            )}
          </div>
          <span className="text-label-sm tabular-nums">
            {step.value === null ? '—' : formatNumber(step.value)}
          </span>
        </div>
      ))}
    </div>
  );
}
