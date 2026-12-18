/**
 * Tracker 로고 (T + 연두 점). src/app/icon.svg 와 같은 도형.
 * 브랜드 색이라 토큰이 아니라 고정 색을 쓴다 (라이트·다크 어디서나 같은 모양)
 */
export function TrackerMark({size = 24, className}: {size?: number; className?: string}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 1024 1024"
      className={className}
    >
      <rect x="16" y="16" width="992" height="992" rx="176" fill="#141619" />
      <path fill="#F2F2EE" d="M196 263H706V369H543V712L424 831H282V818L438 662V369H196Z" />
      <circle cx="785" cy="318" r="58" fill="#D9F57E" />
    </svg>
  );
}

/** 로그인 카드 위 로고 */
export function AuthLogo() {
  return <TrackerMark size={48} />;
}
