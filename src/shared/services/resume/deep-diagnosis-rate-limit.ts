// Rate limit + concurrency cap for deep-diagnosis job creation
// (Astra review #3): the endpoint is anonymous and each job burns
// model quota, so cap creations per IP and jobs in flight.
// In-memory per instance — on Vercel Fluid compute instances are
// reused, so this bounds abuse well enough for a free-quota model;
// it is not a hard global limit across many cold instances.
const WINDOW_MS = 10 * 60 * 1000;
const MAX_JOBS_PER_IP = 5;
const MAX_CONCURRENT_JOBS = 8;

const globalState = globalThis as typeof globalThis & {
  __deepDiagnosisRate?: {
    byIp: Map<string, number[]>;
    inFlight: number;
  };
};

function state() {
  if (!globalState.__deepDiagnosisRate) {
    globalState.__deepDiagnosisRate = { byIp: new Map(), inFlight: 0 };
  }
  return globalState.__deepDiagnosisRate;
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return request.headers.get('x-real-ip') ?? 'unknown';
}

// Returns a note string when the request must be rejected (429),
// or null and reserves a concurrency slot. Caller must call
// releaseDeepDiagnosisSlot() when the job finishes.
export function tryAcquireDeepDiagnosisSlot(ip: string): string | null {
  const s = state();
  const now = Date.now();
  // Opportunistic sweep of stale IP entries (#6).
  for (const [key, stamps] of s.byIp) {
    const fresh = stamps.filter((t) => now - t < WINDOW_MS);
    if (fresh.length === 0) s.byIp.delete(key);
    else s.byIp.set(key, fresh);
  }
  const stamps = s.byIp.get(ip) ?? [];
  if (stamps.length >= MAX_JOBS_PER_IP) return 'rate-limited';
  if (s.inFlight >= MAX_CONCURRENT_JOBS) return 'too-many-concurrent-jobs';
  stamps.push(now);
  s.byIp.set(ip, stamps);
  s.inFlight += 1;
  return null;
}

export function releaseDeepDiagnosisSlot() {
  const s = state();
  s.inFlight = Math.max(0, s.inFlight - 1);
}
