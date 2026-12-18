'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  XAxis,
  type ChartConfig,
} from '@nemo0824/ui/chart';

import {shortDay} from '@/lib/format';

const config = {
  clicks: {label: '클릭', color: 'var(--chart-1)'},
} satisfies ChartConfig;

/** 최근 7일 사람 클릭 막대 */
export function OverviewChart({series}: {series: Array<{date: string; clicks: number}>}) {
  const data = series.map((s) => ({...s, day: shortDay(s.date)}));
  return (
    <ChartContainer config={config} className="h-40 w-full">
      <BarChart data={data} accessibilityLayer title="최근 7일 클릭">
        <CartesianGrid vertical={false} />
        <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} />
        <ChartTooltip content={<ChartTooltipContent hideIndicator />} />
        <Bar dataKey="clicks" fill="var(--c-chart-clicks)" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ChartContainer>
  );
}
