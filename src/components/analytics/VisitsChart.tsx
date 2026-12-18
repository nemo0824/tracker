'use client';

import {
  CartesianGrid,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  Line,
  LineChart,
  XAxis,
  YAxis,
  type ChartConfig,
} from '@nemo0824/ui/chart';

import {shortDay} from '@/lib/format';

const config = {
  visitors: {label: '방문자', color: 'var(--chart-1)'},
  visits: {label: '방문', color: 'var(--chart-2)'},
} satisfies ChartConfig;

/** 날짜별 방문자·방문 (선 2개) */
export function VisitsChart({
  daily,
}: {
  daily: Array<{date: string; visitors: number; visits: number}>;
}) {
  const data = daily.map((d) => ({day: shortDay(d.date), visitors: d.visitors, visits: d.visits}));
  return (
    <ChartContainer config={config} className="h-64 w-full">
      <LineChart data={data} accessibilityLayer title="날짜별 방문" margin={{left: 0, right: 8}}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={32} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <ChartLegend content={<ChartLegendContent />} />
        <Line
          dataKey="visitors"
          type="monotone"
          stroke="var(--c-chart-visitors)"
          strokeWidth={2}
          dot={false}
        />
        <Line
          dataKey="visits"
          type="monotone"
          stroke="var(--c-chart-visits)"
          strokeWidth={2}
          dot={false}
        />
      </LineChart>
    </ChartContainer>
  );
}
