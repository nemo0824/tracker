/** 수집 값(영문 코드) → 화면 이름. 모르는 값은 그대로 보여 준다 */
const LABELS: Record<string, string> = {
  // 기기
  mobile: '모바일',
  desktop: '데스크톱',
  tablet: '태블릿',
  // OS
  ios: 'iOS',
  android: 'Android',
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
  // 브라우저
  chrome: 'Chrome',
  safari: 'Safari',
  samsung: '삼성 인터넷',
  edge: 'Edge',
  whale: '웨일',
  firefox: 'Firefox',
  'in-app': '앱 안 브라우저',
  // 인앱 브라우저
  kakaotalk: '카카오톡',
  instagram: '인스타그램',
  facebook: '페이스북',
  naver: '네이버 앱',
  line: '라인',
  daum: '다음 앱',
  other: '기타',
  // 언어 (브라우저 언어 앞부분)
  ko: '한국어',
  en: '영어',
  ja: '일본어',
  zh: '중국어',
  vi: '베트남어',
  th: '태국어',
  es: '스페인어',
  fr: '프랑스어',
  de: '독일어',
};

export function displayLabel(value: string): string {
  return LABELS[value] ?? value;
}

/** 65_000 → '1분 5초', 4_000 → '4초', 0 → '0초' */
export function formatDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes ? `${minutes}분 ${seconds}초` : `${seconds}초`;
}

/** 0.4567 → '45.7%', 분모 0 → '—' */
export function formatRate(part: number, whole: number): string {
  return whole ? `${((part / whole) * 100).toFixed(1)}%` : '—';
}
