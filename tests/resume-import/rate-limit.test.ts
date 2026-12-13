import assert from 'node:assert/strict';

import {
  clientKeyFromHeaders,
  createSlidingWindowLimiter,
} from '@/shared/services/resume-import/rate-limit';

const now = 1_000;
const limiter = createSlidingWindowLimiter({ limit: 3, windowMs: 1_000 });

assert.equal(limiter.hit('a', now).allowed, true);
assert.equal(limiter.hit('a', now + 10).remaining, 1);
assert.equal(limiter.hit('a', now + 20).allowed, true);
const denied = limiter.hit('a', now + 30);
assert.equal(
  denied.allowed,
  false,
  'the fourth request inside the window is refused'
);
assert.equal(
  denied.retryAfterMs,
  970,
  'retry hint is when the oldest hit expires'
);
assert.equal(
  limiter.hit('b', now + 30).allowed,
  true,
  'other clients are unaffected'
);
assert.equal(limiter.hit('a', now + 999).allowed, false);
assert.equal(limiter.hit('a', now + 1_000).allowed, true, 'the window slides');

// Memory stays bounded: the oldest key is evicted when the map is full.
const bounded = createSlidingWindowLimiter({
  limit: 1,
  windowMs: 10_000,
  maxKeys: 2,
});
bounded.hit('a', now);
bounded.hit('b', now);
bounded.hit('c', now);
assert.equal(bounded.size(), 2);
assert.equal(
  bounded.hit('a', now + 1).allowed,
  true,
  'a was evicted with its history'
);

assert.equal(
  createSlidingWindowLimiter({ limit: 0, windowMs: 0 }).hit('x').allowed,
  true
);

assert.equal(
  clientKeyFromHeaders(
    new Headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' })
  ),
  '203.0.113.7'
);
assert.equal(
  clientKeyFromHeaders(
    new Headers({
      'x-forwarded-for': '',
      'x-nf-client-connection-ip': '198.51.100.4',
    })
  ),
  '198.51.100.4'
);
assert.equal(
  clientKeyFromHeaders(new Headers({ 'x-real-ip': '192.0.2.9' })),
  '192.0.2.9'
);
assert.equal(clientKeyFromHeaders(new Headers()), 'unknown');

console.log('resume-import rate-limit tests passed');
