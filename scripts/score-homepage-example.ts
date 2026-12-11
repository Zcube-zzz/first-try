import assert from 'node:assert/strict';

import example from '../src/shared/services/resume/homepage-example.json';
import { createDeterministicDiagnosis } from '../src/shared/services/resume/scoring';

async function main() {
  // Force the real diagnosis flow onto its local fallback. Never load .env files.
  delete process.env.EVOLINK_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  globalThis.fetch = async () => {
    throw new Error('External requests are forbidden in this script');
  };
  const { runResumeDiagnosis } = await import('../src/shared/services/resume/model');
  const scores: number[] = [];
  for (const resumeText of [example.original, example.rewritten]) {
    const input = { resumeText, targetRole: example.targetRole, jdText: example.jdText };
    const diagnosis = await runResumeDiagnosis(input);
    assert.deepEqual(diagnosis, createDeterministicDiagnosis(input));
    scores.push(diagnosis.score);
    console.log(JSON.stringify({ resumeText, jdText: example.jdText, targetRole: example.targetRole, score: diagnosis.score, keywordMatches: diagnosis.keywordMatches, keywordGaps: diagnosis.keywordGaps }));
  }
  console.log(`Match score: ${scores[0]} → ${scores[1]} (local deterministic diagnosis; not a hiring prediction)`);
  if (example.beforeScore || example.afterScore) {
    assert.deepEqual(scores, [example.beforeScore, example.afterScore]);
  }
}

void main();
