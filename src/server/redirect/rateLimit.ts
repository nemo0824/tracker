/**
 * 메모리 고정 창(window) 요청 횟수 제한. 서버 1대(오라클 VM)를 전제로 한다.
 * 서버를 여러 대로 늘리면 Redis 같은 공용 저장소로 바꿔야 한다
 */
export interface RateLimiter {
  /** 이번 요청을 허용하면 true */
  take(key: string, now?: number): boolean;
}

export function createRateLimiter(options: {
  limit: number;
  windowMs: number;
  maxKeys?: number;
}): RateLimiter {
  const {limit, windowMs, maxKeys = 10_000} = options;
  const buckets = new Map<string, {count: number; resetAt: number}>();

  return {
    take(key, now = Date.now()) {
      const bucket = buckets.get(key);
      if (!bucket || bucket.resetAt <= now) {
        // 오래된 키가 쌓여 메모리가 늘지 않게, 넘치면 만료된 것부터 지운다
        if (buckets.size >= maxKeys) {
          for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k);
          if (buckets.size >= maxKeys) buckets.clear();
        }
        buckets.set(key, {count: 1, resetAt: now + windowMs});
        return true;
      }
      if (bucket.count >= limit) return false;
      bucket.count += 1;
      return true;
    },
  };
}
