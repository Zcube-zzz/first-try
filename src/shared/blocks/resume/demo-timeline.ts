/**
 * The demo card's timeline as a pure function of elapsed time, so the loop
 * rhythm is testable without a browser. One loop is about 12 seconds:
 * scan, annotate line by line, fix three weak lines, hold the result.
 *
 * The texts and scores come from the homepage example, whose 68 → 85 is
 * asserted by `scripts/score-homepage-example.ts` against the real scorer.
 */

export const DEMO_LOOP_MS = 12_000;

const SCAN_END = 1_500;
const ANNOTATE_END = 3_500;
const FIX_STEP_MS = 1_400;
/** Three fixes, then the result holds until the fade-out near the loop end. */
const FIX_END = ANNOTATE_END + 3 * FIX_STEP_MS;
const FADE_START = 11_000;

export type DemoPhase = 'scan' | 'annotate' | 'fixing' | 'done';

export interface DemoState {
  phase: DemoPhase;
  /** Weak lines already labelled red, 0..3. */
  annotated: number;
  /** Fixes completed, 0..3. */
  fixed: number;
  /** Null while scanning. */
  score: number | null;
  /** The card fades out just before the loop restarts. */
  fading: boolean;
}

const SCORES_AFTER_FIX = [73, 79, 85];

/** Which original line each fix replaces (indexes into the weak lines). */
export const DEMO_FIX_NEW_SCORE = SCORES_AFTER_FIX;

export function demoStateAt(ms: number): DemoState {
  const t = ((ms % DEMO_LOOP_MS) + DEMO_LOOP_MS) % DEMO_LOOP_MS;
  if (t < SCAN_END) {
    return { phase: 'scan', annotated: 0, fixed: 0, score: null, fading: false };
  }
  if (t < ANNOTATE_END) {
    // Each label appears on its line, one every 550ms.
    const annotated = [2_050, 2_600, 3_150].filter((at) => t >= at).length;
    return {
      phase: 'annotate',
      annotated,
      fixed: 0,
      score: t >= ANNOTATE_END - 800 ? 68 : null,
      fading: false,
    };
  }
  if (t < FIX_END) {
    const fixed = Math.min(3, Math.floor((t - ANNOTATE_END) / FIX_STEP_MS) + 1);
    const score = SCORES_AFTER_FIX[fixed - 1];
    return { phase: 'fixing', annotated: 3, fixed, score, fading: false };
  }
  return {
    phase: 'done',
    annotated: 3,
    fixed: 3,
    score: 85,
    fading: t >= FADE_START,
  };
}
