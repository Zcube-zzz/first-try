'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, FileText, Loader2, Play } from 'lucide-react';

import { BorderBeam } from '@/shared/components/magicui/border-beam';
import example from '@/shared/services/resume/homepage-example.json';
import { cn } from '@/shared/lib/utils';

import { demoStateAt, type DemoState } from './demo-timeline';

const originalLines = example.original.split('\n');
const rewrittenLines = example.rewritten.split('\n');

interface DemoFix {
  /** The weak line as written, shown with a red wavy underline. */
  old: string;
  /** The replacement, revealed below the old line. */
  new: string;
  /** Why the line is weak, and 已修复 once fixed. */
  label: string;
  /** One log line, added as the fix lands. */
  log: string;
}

/** Weak lines of the example and their verified rewrites. */
function buildFixes(locale: 'zh' | 'en'): DemoFix[] {
  const zh = locale !== 'en';
  return [
    {
      old: originalLines[1],
      new: rewrittenLines[2],
      label: zh ? '无量化' : 'No numbers',
      log: zh ? '量化结果：周报制作 6 小时 → 1 小时' : 'Quantified: weekly report 6h → 1h',
    },
    {
      old: originalLines[2],
      new: rewrittenLines[4],
      label: zh ? '动词弱' : 'Weak verbs',
      log: zh ? '数据规模写清：120 万条交易记录' : 'Scale made explicit: 1.2M records',
    },
    {
      old: originalLines[4],
      new: rewrittenLines[3],
      label: zh ? '表述模糊' : 'Vague',
      log: zh ? '模糊表述改为结果：转化率 3.8% → 4.5%' : 'Vague line → outcome: CVR 3.8% → 4.5%',
    },
  ];
}

const STRONG_LINE = originalLines[3];

function scoreTone(score: number | null) {
  if (score === null) return 'text-slate-400';
  return score >= 80 ? 'text-emerald-600' : 'text-amber-600';
}

function statusText(state: DemoState, locale: 'zh' | 'en') {
  const zh = locale !== 'en';
  if (state.phase === 'scan') return zh ? '识别扫描中…' : 'Scanning…';
  if (state.phase === 'annotate') {
    return zh ? '逐行诊断中' : 'Diagnosing line by line';
  }
  if (state.phase === 'fixing') {
    return zh ? `逐条修复 ${state.fixed}/3` : `Fixing ${state.fixed}/3`;
  }
  return zh ? '诊断完成' : 'Diagnosis complete';
}

/**
 * The landing-page demo: the example resume is scanned, annotated line by
 * line, fixed step by step (68 → 85), holds, and loops. Driven by the pure
 * timeline in `demo-timeline.ts`; respects prefers-reduced-motion by showing
 * the final state without any ticking.
 */
export function ResumeDemoAnimation({
  locale = 'zh',
  showBorderBeam = false,
}: {
  locale?: 'zh' | 'en';
  showBorderBeam?: boolean;
}) {
  const fixes = useMemo(() => buildFixes(locale), [locale]);
  const zh = locale !== 'en';
  const [elapsed, setElapsed] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(query.matches);
    const onChange = () => setReducedMotion(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    const timer = window.setInterval(() => {
      setElapsed((value) => value + 120);
    }, 120);
    return () => window.clearInterval(timer);
  }, [reducedMotion]);

  const state = reducedMotion
    ? { phase: 'done' as const, annotated: 3, fixed: 3, score: 85, fading: false }
    : demoStateAt(elapsed);
  const isAnnotated = (weakIndex: number) => weakIndex < state.annotated;
  const isFixed = (fixIndex: number) => fixIndex < state.fixed;
  const capsule = statusText(state, locale);

  return (
    <div
      className={cn(
        'relative min-w-0 overflow-hidden rounded-xl border border-slate-200/70 bg-white text-slate-900 shadow-[0_32px_100px_rgba(2,8,23,0.35)] transition-opacity duration-700',
        state.fading && 'opacity-0'
      )}
    >
      {showBorderBeam ? (
        <BorderBeam
          size={180}
          duration={10}
          borderWidth={1.5}
          colorFrom="#38bdf8"
          colorTo="#818cf8"
          className="opacity-85"
        />
      ) : null}

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3 sm:px-5">
        <FileText className="size-4 shrink-0 text-blue-600" aria-hidden="true" />
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-500">
          {zh ? '示例简历 · 逐行诊断' : 'Example resume · line-by-line diagnosis'}
        </span>
        <span
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
            state.phase === 'scan' && 'bg-blue-50 text-blue-700',
            state.phase === 'annotate' && 'bg-amber-50 text-amber-700',
            state.phase === 'fixing' && 'bg-blue-50 text-blue-700',
            state.phase === 'done' && 'bg-emerald-50 text-emerald-700'
          )}
        >
          {state.phase === 'scan' ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          ) : state.phase === 'done' ? (
            <Check className="size-3.5" aria-hidden="true" />
          ) : null}
          {capsule}
        </span>
        <span className="rounded-md border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-400">
          {zh ? '示例 · 虚构数据' : 'Example · fictional data'}
        </span>
      </div>

      <div className="grid gap-4 px-4 py-4 sm:px-5 md:grid-cols-[minmax(0,1fr)_auto]">
        <ul className="min-w-0 space-y-2.5" aria-hidden="true">
          <li className="flex items-center gap-2 text-xs text-slate-500">
            <span className="truncate">{originalLines[0]}</span>
          </li>
          <li className="truncate text-sm text-emerald-700">
            <span className="mr-1.5 inline-flex items-center rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
              <Check className="size-3" aria-hidden="true" />
              {zh ? '表述清晰' : 'Clear'}
            </span>
            <span className="truncate">{STRONG_LINE}</span>
          </li>
          {fixes.map((fix, index) => {
            const done = isFixed(index);
            const marked = isAnnotated(index);
            return (
              <li key={index} className="min-w-0">
                <p
                  className={cn(
                    'flex flex-wrap items-center gap-x-2 gap-y-1 text-sm transition-colors duration-500',
                    done ? 'text-slate-400' : 'text-slate-700'
                  )}
                >
                  <span
                    className={cn(
                      'min-w-0 max-w-full truncate rounded-xs',
                      marked &&
                        !done &&
                        'text-red-700 decoration-red-400 underline decoration-wavy underline-offset-4'
                    )}
                  >
                    <span className={cn(done && 'line-through')}>{fix.old}</span>
                  </span>
                  <span
                    className={cn(
                      'inline-flex shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium transition-colors duration-300',
                      done
                        ? 'bg-emerald-50 text-emerald-700 opacity-100'
                        : marked
                          ? 'bg-red-50 text-red-600 opacity-100'
                          : 'opacity-0'
                    )}
                  >
                    {done ? (zh ? '已修复' : 'Fixed') : fix.label}
                  </span>
                </p>
                <div
                  className={cn(
                    'overflow-hidden transition-all duration-500 ease-out',
                    done ? 'mt-1.5 max-h-24 opacity-100' : 'max-h-0 opacity-0'
                  )}
                >
                  <p className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-sm text-emerald-900">
                    {fix.new}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="flex flex-col justify-between gap-3 md:w-44">
          <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-3 text-center">
            <p className="text-[10px] font-medium tracking-wide text-slate-400 uppercase">
              {zh ? '岗位匹配分' : 'Match score'}
            </p>
            <p
              className={cn(
                'mt-1 text-4xl font-semibold tabular-nums transition-colors duration-500',
                scoreTone(state.score)
              )}
            >
              {state.score ?? '··'}
            </p>
            <p className="mt-1 text-[10px] text-slate-400">
              {zh ? '示例 · 虚构数据' : 'Example · fictional data'}
            </p>
          </div>
          <ul
            className={cn(
              'min-h-20 space-y-1.5 rounded-lg border border-slate-100 p-2.5 text-xs transition-colors duration-500',
              state.fixed > 0 ? 'bg-white text-slate-600' : 'text-slate-400'
            )}
            aria-hidden="true"
          >
            {fixes.map((fix, index) => (
              <li
                key={index}
                className={cn(
                  'flex items-start gap-1.5 transition-opacity duration-300',
                  isFixed(index) ? 'opacity-100' : 'opacity-0'
                )}
              >
                <Check className="mt-0.5 size-3 shrink-0 text-emerald-600" aria-hidden="true" />
                <span className="min-w-0">{fix.log}</span>
              </li>
            ))}
            {state.fixed === 0 ? (
              <li className="opacity-60">{zh ? '等待修复…' : 'Waiting for fixes…'}</li>
            ) : null}
          </ul>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 sm:px-5">
        <p className="text-sm font-medium text-slate-700">
          {zh ? '改前' : 'Before'}{' '}
          <span className="text-amber-600">{example.beforeScore}</span>
          {zh ? ' 分' : ''} → {zh ? '改后' : 'After'}{' '}
          <span className="text-emerald-600">{example.afterScore}</span>
          {zh ? ' 分' : ''}
        </p>
        {!reducedMotion ? (
          <span className="inline-flex items-center gap-1 text-xs text-slate-400">
            <Play className="size-3" aria-hidden="true" />
            {zh ? '自动循环演示' : 'Loops automatically'}
          </span>
        ) : null}
      </div>
    </div>
  );
}
