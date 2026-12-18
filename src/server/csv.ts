/**
 * CSV 만들기. 엑셀에서 한글이 깨지지 않게 UTF-8 BOM 을 붙이고,
 * 사용자가 쓴 글(캠페인 이름 등)이 = + - @ 로 시작하면 수식으로 실행되지 않게 앞에 ' 를 붙인다(CSV 주입 방지)
 */
const BOM = '\uFEFF';
const FORMULA_START = /^[=+\-@\t\r]/;

export type CsvCell = string | number | null | undefined;

export function csvCell(value: CsvCell): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(header: string[], rows: CsvCell[][]): string {
  const lines = [header, ...rows].map((row) => row.map(csvCell).join(','));
  return BOM + lines.join('\r\n') + '\r\n';
}

/** 한글 파일 이름도 받게 filename*(RFC 5987)과 ASCII 대체 이름을 같이 준다 */
export function csvResponse(filename: string, body: string): Response {
  const ascii = filename.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');
  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      'Cache-Control': 'no-store',
    },
  });
}
