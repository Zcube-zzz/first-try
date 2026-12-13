/**
 * In-memory sliding-window limiter for the OCR endpoint. OCR is CPU-bound, so
 * a public endpoint needs a cheap brake against page-request floods. It is
 * per server instance (best effort on serverless), not a shared store.
 */
export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

export interface SlidingWindowLimiter {
  hit(key: string, now?: number): RateLimitDecision;
  size(): number;
}

export function createSlidingWindowLimiter(options: {
  limit: number;
  windowMs: number;
  /** Oldest keys are dropped past this so memory stays bounded. */
  maxKeys?: number;
}): SlidingWindowLimiter {
  const limit = Math.max(1, options.limit);
  const windowMs = Math.max(1, options.windowMs);
  const maxKeys = Math.max(1, options.maxKeys ?? 5000);
  const hits = new Map<string, number[]>();

  return {
    hit(key, now = Date.now()) {
      const recent = (hits.get(key) ?? []).filter(
        (time) => now - time < windowMs
      );
      if (recent.length >= limit) {
        hits.set(key, recent);
        return {
          allowed: false,
          remaining: 0,
          retryAfterMs: Math.max(1, windowMs - (now - recent[0])),
        };
      }
      recent.push(now);
      hits.delete(key);
      hits.set(key, recent);
      if (hits.size > maxKeys) {
        const oldest = hits.keys().next();
        if (!oldest.done) hits.delete(oldest.value);
      }
      return {
        allowed: true,
        remaining: limit - recent.length,
        retryAfterMs: 0,
      };
    },
    size() {
      return hits.size;
    },
  };
}

/** Proxies in front of the app set one of these; the first client IP wins. */
export function clientKeyFromHeaders(headers: Headers) {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return (
    headers.get('x-nf-client-connection-ip') ||
    headers.get('x-real-ip') ||
    headers.get('cf-connecting-ip') ||
    'unknown'
  );
}
