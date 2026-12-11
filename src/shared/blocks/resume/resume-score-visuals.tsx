'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useInView, useReducedMotion } from 'framer-motion';
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';

import { cn } from '@/shared/lib/utils';
import type { ResumeSectionScores } from '@/shared/services/resume/types';

function clampScore(value: number) {
  return Math.max(0, Math.min(100, value));
}

function lerpChannel(from: number, to: number, t: number) {
  return Math.round(from + (to - from) * t);
}

/**
 * Interpolates smoothly from red (#ef4444) -> amber/yellow (#f59e0b) -> green (#10b981)
 * as score moves from 0 to 100.
 */
export function getScoreStrokeColor(score: number) {
  const value = clampScore(score);
  const red = [239, 68, 68]; // #ef4444
  const yellow = [245, 158, 11]; // #f59e0b
  const green = [16, 185, 129]; // #10b981

  if (value <= 60) {
    const t = value / 60;
    return `rgb(${lerpChannel(red[0], yellow[0], t)}, ${lerpChannel(red[1], yellow[1], t)}, ${lerpChannel(red[2], yellow[2], t)})`;
  }

  const t = Math.min(1, (value - 60) / 25);
  return `rgb(${lerpChannel(yellow[0], green[0], t)}, ${lerpChannel(yellow[1], green[1], t)}, ${lerpChannel(yellow[2], green[2], t)})`;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
) {
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export interface ResumeScoreArcGaugeProps {
  /** Target score (0-100), or null while pending/scanning */
  score: number | null;
  /** Label shown beneath the score number (e.g. "匹配分" or "/ 100") */
  label?: string;
  /** Optional small badge (e.g. "示例") */
  badge?: string;
  /** Gauge outer diameter in px */
  size?: number;
  /** Stroke thickness in px */
  strokeWidth?: number;
  /** Wait until element enters viewport before animating from 0 */
  animateOnView?: boolean;
  /** Duration of score transition in ms */
  durationMs?: number;
  /** Accessible label */
  ariaLabel?: string;
  className?: string;
}

export function ResumeScoreArcGauge({
  score,
  label,
  badge,
  size = 132,
  strokeWidth = 10,
  animateOnView = true,
  durationMs = 900,
  ariaLabel,
  className,
}: ResumeScoreArcGaugeProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const isInView = useInView(containerRef, { once: true, amount: 0.25 });
  const prefersReducedMotion = useReducedMotion();
  const [animatedValue, setAnimatedValue] = useState<number>(() =>
    prefersReducedMotion && typeof score === 'number' ? clampScore(score) : 0
  );
  const currentValueRef = useRef<number>(animatedValue);

  const shouldAnimate = !animateOnView || isInView;

  useEffect(() => {
    if (score === null) {
      currentValueRef.current = 0;
      setAnimatedValue(0);
      return;
    }

    const target = clampScore(score);

    if (!shouldAnimate) {
      return;
    }

    if (prefersReducedMotion) {
      currentValueRef.current = target;
      setAnimatedValue(target);
      return;
    }

    const from = currentValueRef.current;
    if (Math.abs(target - from) < 0.01) {
      currentValueRef.current = target;
      setAnimatedValue(target);
      return;
    }

    let frameId = 0;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = from + (target - from) * eased;
      currentValueRef.current = next;
      setAnimatedValue(next);

      if (progress < 1) {
        frameId = window.requestAnimationFrame(step);
      } else {
        currentValueRef.current = target;
        setAnimatedValue(target);
      }
    };

    frameId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frameId);
  }, [score, shouldAnimate, prefersReducedMotion, durationMs]);

  const startAngle = 230; // bottom-left (230 deg clockwise from 12 o'clock)
  const sweepAngle = 260; // 260-degree open-bottom arc
  const endAngle = startAngle + sweepAngle; // 490 deg (= 130 deg, bottom-right)
  const cx = size / 2;
  const cy = size / 2;
  const radius = Math.max(16, (size - strokeWidth) / 2 - 2);
  const arcPath = useMemo(
    () => describeArc(cx, cy, radius, startAngle, endAngle),
    [cx, cy, radius]
  );
  const arcLength = 2 * Math.PI * radius * (sweepAngle / 360);
  const normalizedProgress =
    score === null ? 0 : clampScore(animatedValue) / 100;
  const dashOffset = arcLength * (1 - normalizedProgress);
  const activeColor =
    score === null ? '#94a3b8' : getScoreStrokeColor(animatedValue);
  const displayNumber = score === null ? '--' : Math.round(animatedValue);

  return (
    <div
      ref={containerRef}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={score === null ? undefined : Math.round(clampScore(score))}
      aria-label={ariaLabel ?? label ?? 'Score'}
      className={cn(
        'relative inline-flex flex-col items-center justify-center select-none',
        className
      )}
    >
      <div className="relative" style={{ width: size, height: size * 0.88 }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="overflow-visible"
          aria-hidden="true"
        >
          <path
            d={arcPath}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            className="text-slate-200 dark:text-zinc-800"
          />
          {score !== null && normalizedProgress > 0.002 ? (
            <path
              d={arcPath}
              fill="none"
              stroke={activeColor}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={arcLength}
              strokeDashoffset={dashOffset}
              style={{
                filter: `drop-shadow(0 0 6px ${activeColor}40)`,
              }}
            />
          ) : null}
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pt-2 text-center">
          <span
            className={cn(
              'leading-none font-semibold tracking-tight tabular-nums',
              size >= 140 ? 'text-4xl' : 'text-3xl'
            )}
            style={{ color: score === null ? undefined : activeColor }}
          >
            {displayNumber}
          </span>
          {label ? (
            <span className="text-muted-foreground mt-1 text-[11px] font-medium">
              {label}
            </span>
          ) : null}
        </div>
      </div>

      {badge ? (
        <span className="mt-0.5 rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-slate-400">
          {badge}
        </span>
      ) : null}
    </div>
  );
}

export interface ResumeDimensionRadarProps {
  scores: ResumeSectionScores;
  title?: string;
  locale?: 'zh' | 'en';
  labels?: Partial<Record<keyof ResumeSectionScores, string>>;
  className?: string;
}

export function ResumeDimensionRadar({
  scores,
  title,
  locale = 'zh',
  labels,
  className,
}: ResumeDimensionRadarProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const isInView = useInView(containerRef, { once: true, amount: 0.25 });
  const prefersReducedMotion = useReducedMotion();
  const [isDesktop, setIsDesktop] = useState<boolean | null>(null);

  useEffect(() => {
    const query = window.matchMedia('(min-width: 640px)');
    const update = () => setIsDesktop(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  const dimensions = useMemo(
    () => [
      {
        key: 'keywords' as const,
        axis: locale === 'en' ? 'Keywords' : '关键词',
        fullLabel:
          labels?.keywords ?? (locale === 'en' ? 'Keywords' : '关键词匹配'),
        value: clampScore(scores.keywords),
      },
      {
        key: 'experience' as const,
        axis: locale === 'en' ? 'Experience' : '经历',
        fullLabel:
          labels?.experience ?? (locale === 'en' ? 'Experience' : '经历质量'),
        value: clampScore(scores.experience),
      },
      {
        key: 'ats' as const,
        axis: 'ATS',
        fullLabel:
          labels?.ats ?? (locale === 'en' ? 'ATS structure' : 'ATS 结构'),
        value: clampScore(scores.ats),
      },
      {
        key: 'readability' as const,
        axis: locale === 'en' ? 'Readability' : '可读性',
        fullLabel:
          labels?.readability ?? (locale === 'en' ? 'Readability' : '可读性'),
        value: clampScore(scores.readability),
      },
    ],
    [labels, locale, scores]
  );

  const shouldDrawRadar = Boolean(isInView || prefersReducedMotion);

  return (
    <div ref={containerRef} className={cn('space-y-3', className)}>
      {title ? <div className="text-sm font-medium">{title}</div> : null}

      {isDesktop ? (
        <div className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-900/50">
          <div className="h-[220px] w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%" minWidth={200} minHeight={200}>
              <RadarChart
                cx="50%"
                cy="50%"
                outerRadius="72%"
                data={dimensions}
              >
                <PolarGrid
                  stroke="currentColor"
                  className="text-slate-300/80 dark:text-zinc-700/80"
                />
                <PolarAngleAxis
                  dataKey="axis"
                  tick={{
                    fill: 'currentColor',
                    fontSize: 12,
                    fontWeight: 500,
                  }}
                  className="text-slate-600 dark:text-slate-300"
                />
                <PolarRadiusAxis
                  angle={90}
                  domain={[0, 100]}
                  tick={false}
                  axisLine={false}
                />
                <Tooltip
                  formatter={(value) => [
                    `${Array.isArray(value) ? value.join(', ') : (value ?? '')} / 100`,
                    locale === 'en' ? 'Score' : '评分',
                  ]}
                  labelFormatter={(_, payload) => {
                    const item = payload?.[0]?.payload as
                      | { fullLabel?: string; axis?: string }
                      | undefined;
                    return item?.fullLabel ?? item?.axis ?? '';
                  }}
                  contentStyle={{
                    borderRadius: '0.5rem',
                    fontSize: '0.75rem',
                    borderColor: 'rgba(148, 163, 184, 0.35)',
                  }}
                />
                {shouldDrawRadar ? (
                  <Radar
                    name={title ?? 'Score'}
                    dataKey="value"
                    stroke="#2563eb"
                    strokeWidth={2}
                    fill="#38bdf8"
                    fillOpacity={0.28}
                    dot={{ r: 3.5, fill: '#2563eb', strokeWidth: 0 }}
                    isAnimationActive={!prefersReducedMotion}
                    animationBegin={0}
                    animationDuration={850}
                    animationEasing="ease-out"
                  />
                ) : null}
              </RadarChart>
            </ResponsiveContainer>
          </div>

          <div className="mt-2 grid grid-cols-4 gap-2 border-t border-slate-200/70 pt-2.5 text-center dark:border-zinc-800">
            {dimensions.map((item) => {
              const color = getScoreStrokeColor(item.value);
              return (
                <div key={item.key} className="min-w-0">
                  <div className="text-muted-foreground truncate text-[11px]">
                    {item.axis}
                  </div>
                  <div
                    className="mt-0.5 text-sm font-semibold tabular-nums"
                    style={{ color }}
                  >
                    {item.value}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="grid gap-3">
          {dimensions.map((item) => {
            const color = getScoreStrokeColor(item.value);
            const widthPercent = shouldDrawRadar ? item.value : 0;
            return (
              <div key={item.key} className="space-y-1.5">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="text-muted-foreground">{item.fullLabel}</span>
                  <span
                    className="font-semibold tabular-nums"
                    style={{ color }}
                  >
                    {item.value}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800">
                  <div
                    className={cn(
                      'h-full rounded-full',
                      !prefersReducedMotion &&
                        'transition-[width] duration-700 ease-out'
                    )}
                    style={{
                      width: `${widthPercent}%`,
                      backgroundColor: color,
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
