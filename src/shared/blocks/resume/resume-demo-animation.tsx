'use client';

import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  FileText,
  MousePointerClick,
  ScanSearch,
  Sparkles,
} from 'lucide-react';

import { BorderBeam } from '@/shared/components/magicui/border-beam';
import { cn } from '@/shared/lib/utils';

import { ResumeScoreArcGauge } from './resume-score-visuals';

type DemoStage = 'diagnose' | 'score' | 'confirm' | 'optimize';

const stages: DemoStage[] = ['diagnose', 'score', 'confirm', 'optimize'];

export function ResumeDemoAnimation({
  locale = 'zh',
  showBorderBeam = false,
}: {
  locale?: 'zh' | 'en';
  showBorderBeam?: boolean;
}) {
  const [stageIndex, setStageIndex] = useState(0);
  const stage = stages[stageIndex];
  const copy = getDemoCopy(locale);

  useEffect(() => {
    const reduceMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    if (reduceMotion) {
      setStageIndex(3);
      return;
    }

    const interval = window.setInterval(() => {
      setStageIndex((current) => (current + 1) % stages.length);
    }, 2400);

    return () => window.clearInterval(interval);
  }, []);

  const targetScore =
    stage === 'diagnose' ? null : stage === 'optimize' ? 88 : 62;

  return (
    <div className="relative min-w-0 overflow-hidden rounded-xl border border-slate-200/80 bg-white p-4 shadow-[0_32px_100px_rgba(2,8,23,0.28)] backdrop-blur sm:p-6 dark:border-white/10 dark:bg-zinc-950/95">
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

      <style>{`
        @keyframes resumefit-scan-flow {
          0% { transform: translateY(0); opacity: 0; }
          20%, 72% { opacity: 1; }
          100% { transform: translateY(124px); opacity: 0; }
        }
        @keyframes resumefit-click-flow {
          0% { transform: translate(22px, 18px) scale(0.96); opacity: 0; }
          35%, 72% { transform: translate(0, 0) scale(1); opacity: 1; }
          100% { transform: translate(0, 0) scale(0.92); opacity: 0; }
        }
        @keyframes resumefit-reveal-flow {
          0% { opacity: 0; transform: translateY(8px); }
          100% { opacity: 1; transform: translateY(0); }
        }
        @media (prefers-reduced-motion: reduce) {
          .resumefit-flow-motion {
            animation: none !important;
            transform: none !important;
            opacity: 1 !important;
          }
        }
      `}</style>

      <div className="mb-5 grid grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] items-center gap-1 sm:gap-2">
        {stages.map((item, index) => (
          <FragmentedFlowNode
            key={item}
            active={index === stageIndex}
            done={index < stageIndex}
            label={copy.flow[item]}
            showArrow={index < stages.length - 1}
          />
        ))}
      </div>

      <div className="grid min-w-0 items-center gap-5 md:grid-cols-[minmax(0,1fr)_8.75rem]">
        <div className="relative min-w-0 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:p-5 dark:border-white/10 dark:bg-zinc-900">
          {stage === 'diagnose' ? (
            <span className="resumefit-flow-motion absolute inset-x-5 top-20 z-10 h-0.5 animate-[resumefit-scan-flow_1.8s_ease-in-out_infinite] bg-blue-500 shadow-[0_0_18px_rgba(37,99,235,0.8)]" />
          ) : null}

          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <FileText className="size-4 shrink-0 text-blue-600" />
              <span className="truncate">{copy.file}</span>
              <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-zinc-800 dark:text-slate-300">
                {copy.exampleTag}
              </span>
            </div>
            <StatusBadge stage={stage} copy={copy} />
          </div>

          <div className="space-y-3.5">
            <div className="rounded-md border border-slate-200/80 bg-slate-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-950/80">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                  <span>{copy.section}</span>
                  <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:bg-blue-950/70 dark:text-blue-300">
                    {copy.excerptLabel}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 text-[10px] text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <span className="size-1.5 rounded-full bg-emerald-500" />
                    {copy.matchedLegend}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-2.5 border-b-2 border-dashed border-rose-500" />
                    {copy.missingLegend}
                  </span>
                </div>
              </div>

              <p className="text-xs leading-6 text-slate-700 dark:text-slate-300">
                {copy.excerptParts.map((part, idx) =>
                  part.matched ? (
                    <mark
                      key={idx}
                      className="mx-0.5 rounded bg-emerald-100 px-1 py-0.5 font-medium text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-300"
                    >
                      {part.text}
                    </mark>
                  ) : (
                    <span key={idx}>{part.text}</span>
                  )
                )}
              </p>

              <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-slate-200/80 pt-2 text-xs dark:border-zinc-800">
                {copy.missingKeywords.map((keyword) => (
                  <span
                    key={keyword}
                    title={copy.missingNote}
                    className="border-b-2 border-dashed border-rose-500 pb-0.5 font-medium text-rose-600 dark:text-rose-400"
                  >
                    {keyword}
                  </span>
                ))}
                <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[11px] text-rose-600 dark:bg-rose-950/60 dark:text-rose-300">
                  {copy.missingNote}
                </span>
              </div>
            </div>

            <div className="rounded-md bg-slate-50 p-3.5 dark:bg-zinc-950">
              <p
                className={cn(
                  'text-sm text-slate-500',
                  stage === 'optimize' &&
                    'line-through decoration-slate-500 decoration-2'
                )}
              >
                {copy.old}
              </p>
              {stage === 'optimize' ? (
                <p className="resumefit-flow-motion mt-2.5 animate-[resumefit-reveal-flow_500ms_ease-out_forwards] text-sm font-medium text-green-700 dark:text-green-400">
                  {copy.next}
                </p>
              ) : null}
            </div>

            {stage === 'confirm' ? (
              <div className="relative rounded-md border border-blue-200 bg-blue-50 p-4 dark:border-blue-900/60 dark:bg-blue-950/30">
                <div className="mb-3 flex items-center gap-2 text-sm font-medium text-blue-700 dark:text-blue-300">
                  <Sparkles className="size-4" />
                  {copy.confirmTitle}
                </div>
                <button
                  type="button"
                  className="inline-flex h-9 items-center justify-center rounded-md bg-blue-600 px-4 text-sm font-medium text-white"
                >
                  {copy.optimize}
                </button>
                <MousePointerClick className="resumefit-flow-motion pointer-events-none absolute right-8 bottom-5 size-8 animate-[resumefit-click-flow_1.4s_ease-in-out_infinite] fill-white text-slate-950 drop-shadow-md dark:fill-zinc-950 dark:text-white" />
              </div>
            ) : null}
          </div>
        </div>

        <div className="flex items-center justify-center md:flex-col">
          <ResumeScoreArcGauge
            score={targetScore}
            label={copy.score}
            badge={copy.scoreExampleTag}
            size={128}
            strokeWidth={9}
            animateOnView={false}
            durationMs={950}
            ariaLabel={`${copy.score} (${copy.exampleTag})`}
          />
        </div>
      </div>
    </div>
  );
}

function FragmentedFlowNode({
  active,
  done,
  label,
  showArrow,
}: {
  active: boolean;
  done: boolean;
  label: string;
  showArrow: boolean;
}) {
  return (
    <>
      <div
        className={cn(
          'flex h-9 min-w-0 items-center justify-center gap-1 rounded-md border bg-white px-1 text-[11px] font-medium text-slate-500 transition sm:h-10 sm:gap-2 sm:px-2 sm:text-xs dark:bg-zinc-950',
          active && 'border-blue-600 bg-blue-50 text-blue-700 shadow-sm',
          done && 'border-green-600 bg-green-50 text-green-700'
        )}
      >
        {done ? (
          <Check className="hidden size-3.5 shrink-0 sm:block sm:size-4" />
        ) : (
          <ScanSearch className="hidden size-3.5 shrink-0 sm:block sm:size-4" />
        )}
        <span className="truncate">{label}</span>
      </div>
      {showArrow ? (
        <ArrowRight
          className={cn(
            'size-3.5 shrink-0 text-slate-300 transition sm:size-4',
            (done || active) && 'text-blue-500'
          )}
        />
      ) : null}
    </>
  );
}

function StatusBadge({
  stage,
  copy,
}: {
  stage: DemoStage;
  copy: ReturnType<typeof getDemoCopy>;
}) {
  const tone =
    stage === 'optimize'
      ? 'bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300'
      : 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300';

  return (
    <span
      className={cn(
        'shrink-0 rounded-full px-2.5 py-1 text-xs font-medium',
        tone
      )}
    >
      {copy.badge[stage]}
    </span>
  );
}

function getDemoCopy(locale: 'zh' | 'en') {
  if (locale === 'en') {
    return {
      file: 'my-resume.pdf',
      exampleTag: 'Example',
      scoreExampleTag: 'Example score',
      section: 'Experience',
      excerptLabel: 'Example · JD Keywords',
      matchedLegend: 'In resume',
      missingLegend: 'Missing',
      excerptParts: [
        { text: 'Owned ', matched: false },
        { text: 'Requirements', matched: true },
        {
          text: ' and workflow specs for an internal assistant, collaborating on ',
          matched: false,
        },
        { text: 'LLM', matched: true },
        { text: ' Q&A flows and ', matched: false },
        { text: 'Data Analysis', matched: true },
        { text: ' reviews.', matched: false },
      ],
      missingKeywords: ['A/B Testing', 'Prompt Eval'],
      missingNote: 'Required by JD, missing in resume',
      score: 'Match score',
      old: 'Responsible for user growth campaigns',
      next: 'Led 3 growth campaigns, improving signup conversion by 18%',
      optimize: 'Start optimization',
      confirmTitle: 'Optimization available',
      flow: {
        diagnose: 'Diagnose',
        score: 'Score',
        confirm: 'Confirm',
        optimize: 'Rewrite',
      },
      badge: {
        diagnose: 'Reading resume',
        score: 'Score found',
        confirm: 'Awaiting click',
        optimize: 'Optimized',
      },
    };
  }

  return {
    file: '我的简历.pdf',
    exampleTag: '示例',
    scoreExampleTag: '示例评分',
    section: '工作经历',
    excerptLabel: '示例 · JD 关键词比对',
    matchedLegend: '简历已有',
    missingLegend: 'JD 缺失',
    excerptParts: [
      { text: '参与内部知识助手的', matched: false },
      { text: '需求分析', matched: true },
      { text: '与流程梳理，配合研发推进', matched: false },
      { text: 'LLM', matched: true },
      { text: '问答联调与日常', matched: false },
      { text: '数据分析', matched: true },
      { text: '复盘。', matched: false },
    ],
    missingKeywords: ['A/B 测试', 'Prompt 评测'],
    missingNote: 'JD 要求，简历里没有',
    score: '匹配分',
    old: '负责用户增长活动',
    next: '主导 3 场增长活动，注册转化率提升 18%',
    optimize: '开始优化',
    confirmTitle: '是否开始优化这份简历？',
    flow: {
      diagnose: '诊断',
      score: '评分',
      confirm: '确认',
      optimize: '改写',
    },
    badge: {
      diagnose: '读取简历',
      score: '显示评分',
      confirm: '等待点击',
      optimize: '已优化',
    },
  };
}
