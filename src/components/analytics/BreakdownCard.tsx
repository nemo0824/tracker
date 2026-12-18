import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@nemo0824/ui';

import {formatNumber} from '@/lib/format';
import {formatDuration} from '@/lib/labels';

export interface BreakdownColumn {
  key: string;
  label: string;
  /** 숫자 표시: 기본 개수, duration = ms → '1분 5초', percent = 0~100 → '45%' */
  format?: 'number' | 'duration' | 'percent';
}

function formatValue(value: number, format: BreakdownColumn['format']): string {
  if (format === 'duration') return formatDuration(value);
  if (format === 'percent') return `${Math.round(value)}%`;
  return formatNumber(value);
}

export interface BreakdownItem {
  label: string;
  /** 막대 길이 기준 값 (첫 숫자 칸) */
  values: Record<string, number>;
  /** 이름 아래 작은 글씨 (예: 자주 나온 속성값) */
  note?: string;
  /** 이름 옆 표시 (예: 전환) */
  badge?: string;
}

/**
 * 묶음 표 하나 (유입·기기 등). 첫 숫자 칸 기준으로 옅은 막대를 깔아 한눈에 비율이 보이게 한다.
 * 서버 컴포넌트 — 상호작용 없음
 */
export function BreakdownCard({
  title,
  description,
  labelHeader,
  columns,
  items,
  emptyMessage = '기간 안에 기록이 없습니다.',
}: {
  title: string;
  description?: string;
  labelHeader: string;
  columns: BreakdownColumn[];
  items: BreakdownItem[];
  emptyMessage?: string;
}) {
  const barKey = columns[0]?.key ?? '';
  const max = Math.max(1, ...items.map((i) => i.values[barKey] ?? 0));
  return (
    <Card className="gap-nemo-3">
      <CardHeader>
        <CardTitle className="text-label-lg">{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="text-body-sm text-text-dimmed">{emptyMessage}</p>
        ) : (
          <Table aria-label={title}>
            <TableHeader>
              <TableRow>
                <TableHead>{labelHeader}</TableHead>
                {columns.map((c) => (
                  <TableHead key={c.key} className="text-right">
                    {c.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.label}>
                  <TableCell className="relative max-w-56">
                    <span
                      aria-hidden
                      className="bg-primary-light absolute inset-y-1 left-0 rounded-sm"
                      style={{width: `${((item.values[barKey] ?? 0) / max) * 100}%`}}
                    />
                    <span className="gap-nemo-1 relative flex items-center">
                      <span className="truncate" title={item.label}>
                        {item.label}
                      </span>
                      {item.badge ? (
                        <Badge color="primary" variant="light" size="xs">
                          {item.badge}
                        </Badge>
                      ) : null}
                    </span>
                    {item.note ? (
                      <span
                        className="text-label-xs text-text-dimmed relative block truncate"
                        title={item.note}
                      >
                        {item.note}
                      </span>
                    ) : null}
                  </TableCell>
                  {columns.map((c) => (
                    <TableCell key={c.key} className="text-right tabular-nums">
                      {formatValue(item.values[c.key] ?? 0, c.format)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
