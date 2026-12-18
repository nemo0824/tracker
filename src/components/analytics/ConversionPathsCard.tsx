import {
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
import {formatRate} from '@/lib/labels';

import type {Insights} from '@/server/insights';

const TIME_BUCKETS = [
  {key: 'sameDay', label: '당일'},
  {key: 'within7Days', label: '1~7일'},
  {key: 'within30Days', label: '8~30일'},
  {key: 'over30Days', label: '31일 이상'},
] as const;

/**
 * 전환 경로: 같은 전환을 "마지막 유입"(그 방문의 출처)과 "처음 유입"(맨 처음 온 출처)으로 나란히.
 * 두 숫자가 다른 출처 = 처음 알게 해 준 곳과 마지막에 데려온 곳이 다르다는 뜻. 서버 컴포넌트
 */
export function ConversionPathsCard({insights}: {insights: Insights}) {
  const {conversions, crossChannel, paths, timeToConvert} = insights;
  return (
    <Card className="gap-nemo-3">
      <CardHeader>
        <CardTitle className="text-label-lg">전환 경로</CardTitle>
        <CardDescription>
          마지막 유입 = 전환한 방문이 들어온 곳 · 처음 유입 = 그 사람이 맨 처음 들어온 곳
        </CardDescription>
      </CardHeader>
      <CardContent className="gap-nemo-4 flex flex-col">
        {conversions === 0 ? (
          <p className="text-body-sm text-text-dimmed">
            기간 안에 전환이 없습니다. 설정 → 전환에 이벤트 이름을 등록했는지 확인하세요.
          </p>
        ) : (
          <>
            <p className="text-body-sm">
              전환 {formatNumber(conversions)}건 중{' '}
              <strong className="tabular-nums">{formatNumber(crossChannel)}건</strong>(
              {formatRate(crossChannel, conversions)})은 처음엔 다른 경로로 왔던 사람입니다.
            </p>
            <Table aria-label="전환 경로">
              <TableHeader>
                <TableRow>
                  <TableHead>출처 / 매체</TableHead>
                  <TableHead className="text-right">마지막 유입</TableHead>
                  <TableHead className="text-right">처음 유입</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paths.map((row) => (
                  <TableRow key={row.label}>
                    <TableCell className="max-w-56 truncate" title={row.label}>
                      {row.label}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatNumber(row.lastTouch)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatNumber(row.firstTouch)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div>
              <p className="text-label-xs text-text-dimmed mb-nemo-2">
                처음 온 날부터 전환까지 걸린 시간
              </p>
              <dl className="gap-nemo-3 grid grid-cols-4">
                {TIME_BUCKETS.map((bucket) => (
                  <div key={bucket.key}>
                    <dt className="text-label-xs text-text-dimmed">{bucket.label}</dt>
                    <dd className="text-heading-h5 tabular-nums">
                      {formatNumber(timeToConvert[bucket.key])}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
