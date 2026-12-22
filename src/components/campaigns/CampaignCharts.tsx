'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  Line,
  LineChart,
  ReferenceLine,
  XAxis,
  YAxis,
  type ChartConfig,
} from '@nemo0824/ui/chart';

import {shortDay} from '@/lib/format';

/** 범주색은 5개까지(--chart-1~5). 링크가 더 많으면 클릭 많은 4개 + 기타 */
const MAX_SERIES = 5;

export interface ChartLink {
  id: string;
  channel: string;
  clicks: number;
}

function groupSeries(links: ChartLink[]) {
  const sorted = [...links].sort((a, b) => b.clicks - a.clicks);
  if (sorted.length <= MAX_SERIES) return {shown: sorted, rest: [] as ChartLink[]};
  return {shown: sorted.slice(0, MAX_SERIES - 1), rest: sorted.slice(MAX_SERIES - 1)};
}

/** 채널별 사람 클릭 비교 (가로 막대, 많은 순) */
export function ChannelChart({links}: {links: ChartLink[]}) {
  const data = [...links]
    .sort((a, b) => b.clicks - a.clicks)
    .map((l) => ({channel: l.channel, clicks: l.clicks}));
  const config = {clicks: {label: '클릭', color: 'var(--chart-1)'}} satisfies ChartConfig;
  return (
    <ChartContainer
      config={config}
      className="w-full"
      style={{height: Math.max(120, data.length * 36 + 24)}}
    >
      <BarChart
        data={data}
        layout="vertical"
        accessibilityLayer
        title="채널별 클릭"
        margin={{left: 8, right: 16}}
      >
        <CartesianGrid horizontal={false} />
        <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} />
        <YAxis type="category" dataKey="channel" width={96} tickLine={false} axisLine={false} />
        <ChartTooltip content={<ChartTooltipContent hideIndicator />} />
        <Bar dataKey="clicks" fill="var(--c-chart-clicks)" radius={[0, 4, 4, 0]} />
      </BarChart>
    </ChartContainer>
  );
}

/** 최근 30일 날짜별 채널 클릭 (선). 그래프 메모가 있는 날엔 세로 점선과 짧은 글 */
export function DailyChart({
  links,
  daily,
  notes = [],
}: {
  links: ChartLink[];
  daily: Array<{date: string; byLink: Record<string, number>}>;
  notes?: Array<{day: string; text: string}>;
}) {
  // 같은 날 메모가 여러 개면 한 줄로 합친다. 차트 범위 밖 날짜는 그리지 않는다
  const inRange = new Set(daily.map((d) => d.date));
  const noteByDay = new Map<string, string>();
  for (const n of notes) {
    if (!inRange.has(n.day)) continue;
    noteByDay.set(n.day, noteByDay.has(n.day) ? `${noteByDay.get(n.day)} · ${n.text}` : n.text);
  }
  const {shown, rest} = groupSeries(links);
  const keys = shown.map((_, i) => `s${i}`);
  const config: ChartConfig = Object.fromEntries(
    shown.map((l, i) => [keys[i], {label: l.channel, color: `var(--chart-${i + 1})`}])
  );
  if (rest.length) config.etc = {label: '기타', color: `var(--chart-${MAX_SERIES})`};

  const data = daily.map((d) => {
    const row: Record<string, number | string> = {day: shortDay(d.date)};
    shown.forEach((l, i) => {
      row[keys[i]!] = d.byLink[l.id] ?? 0;
    });
    if (rest.length) row.etc = rest.reduce((sum, l) => sum + (d.byLink[l.id] ?? 0), 0);
    return row;
  });
  const seriesKeys = rest.length ? [...keys, 'etc'] : keys;

  return (
    <ChartContainer config={config} className="h-64 w-full">
      <LineChart
        data={data}
        accessibilityLayer
        title="최근 30일 채널별 클릭"
        margin={{left: 0, right: 8}}
      >
        <CartesianGrid vertical={false} />
        <XAxis dataKey="day" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={32} />
        <ChartTooltip content={<ChartTooltipContent />} />
        {/* 좁은 화면: 이름을 쪼개지 않고(nowrap) 항목 단위로 다음 줄에 넘긴다 */}
        <ChartLegend
          content={<ChartLegendContent className="flex-wrap gap-x-4 gap-y-1 whitespace-nowrap" />}
        />
        {[...noteByDay].map(([day, text]) => {
          // 오른쪽 절반의 메모는 글자를 선 왼쪽에 둔다 (오늘 메모가 차트 끝에서 잘리지 않게)
          const rightHalf = daily.findIndex((d) => d.date === day) > daily.length / 2;
          const shown = text.length > 12 ? `${text.slice(0, 12)}…` : text;
          return (
            <ReferenceLine
              key={day}
              x={shortDay(day)}
              stroke="var(--text-dimmed)"
              strokeDasharray="4 4"
              label={({viewBox}: {viewBox?: {x?: number; y?: number}}) => (
                <text
                  x={(viewBox?.x ?? 0) + (rightHalf ? -4 : 4)}
                  y={(viewBox?.y ?? 0) + 12}
                  textAnchor={rightHalf ? 'end' : 'start'}
                  fontSize={11}
                  fill="var(--text-dimmed)"
                >
                  {shown}
                </text>
              )}
            />
          );
        })}
        {seriesKeys.map((key) => (
          <Line
            key={key}
            dataKey={key}
            type="monotone"
            stroke={`var(--c-chart-${key})`}
            strokeWidth={2}
            dot={false}
          />
        ))}
      </LineChart>
    </ChartContainer>
  );
}
