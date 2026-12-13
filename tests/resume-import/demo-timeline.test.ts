import assert from 'node:assert/strict';

import {
  DEMO_LOOP_MS,
  demoStateAt,
} from '@/shared/blocks/resume/demo-timeline';

// The demo loop's rhythm, checked without a browser.

function check(name: string, at: number, expected: Partial<ReturnType<typeof demoStateAt>>) {
  const state = demoStateAt(at);
  for (const [key, value] of Object.entries(expected)) {
    assert.deepEqual(state[key as keyof typeof state], value, `${name}: ${key}`);
  }
}

check('starts with a scan', 0, { phase: 'scan', score: null, annotated: 0, fading: false });
check('labels appear during annotation', 2_400, { phase: 'annotate', annotated: 1, score: null });
check('score shows 68 at the end of the annotation', 3_200, { phase: 'annotate', annotated: 3, score: 68 });
check('first fix raises the score to 73', 4_000, { phase: 'fixing', fixed: 1, score: 73, annotated: 3 });
check('second fix raises the score to 79', 5_500, { phase: 'fixing', fixed: 2, score: 79 });
check('third fix lands on 85', 7_200, { phase: 'fixing', fixed: 3, score: 85 });
check('the result holds', 9_000, { phase: 'done', fixed: 3, score: 85, fading: false });
check('the card fades before the loop restarts', 11_500, { phase: 'done', score: 85, fading: true });
check('the loop wraps around', DEMO_LOOP_MS + 200, { phase: 'scan', score: null, fading: false });

// Monotonic: score never goes backwards within a loop, and the loop is ~12s.
let previous = 0;
for (let ms = 0; ms < DEMO_LOOP_MS; ms += 50) {
  const state = demoStateAt(ms);
  const score = state.score ?? 0;
  if (state.phase !== 'scan' && state.phase !== 'annotate') {
    assert.ok(score >= previous, `score ${score} >= ${previous} at ${ms}ms`);
  }
  if (state.phase === 'fixing' || state.phase === 'done') previous = score;
}
assert.equal(demoStateAt(11_999).score, 85);
console.log('demo timeline tests passed');
