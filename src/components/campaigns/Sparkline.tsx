/** 표 안에 들어가는 작은 추이선 (차트 라이브러리 없이 SVG 하나) */
export function Sparkline({values, label}: {values: number[]; label: string}) {
  const width = 96;
  const height = 24;
  const max = Math.max(...values, 1);
  const step = values.length > 1 ? width / (values.length - 1) : width;
  const points = values
    .map((v, i) => `${(i * step).toFixed(1)},${(height - 2 - (v / max) * (height - 4)).toFixed(1)}`)
    .join(' ');

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
    >
      <polyline
        points={points}
        fill="none"
        strokeWidth={1.5}
        className="stroke-chart-1"
        strokeLinejoin="round"
      />
    </svg>
  );
}
