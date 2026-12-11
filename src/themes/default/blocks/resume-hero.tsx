'use client';

import { ChangeEvent, DragEvent, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  FileText,
  LoaderCircle,
  Sparkles,
  UploadCloud,
} from 'lucide-react';

import { useRouter } from '@/core/i18n/navigation';
import { ResumeDemoAnimation } from '@/shared/blocks/resume';
import { Particles } from '@/shared/components/magicui/particles';
import { Button } from '@/shared/components/ui/button';
import { cn } from '@/shared/lib/utils';
import example from '@/shared/services/resume/homepage-example.json';
import type { ResumeExtractionResult } from '@/shared/services/resume/types';
import { Section } from '@/shared/types/blocks/landing';

const storageKey = 'resumefit.workflow.v1';
const maxFileSize = 10 * 1024 * 1024;
const HERO_ROLES = {
  zh: ['AI 产品经理', '数据分析', '运营', '产品经理', '软件研发'],
  en: [
    'AI Product Manager',
    'Data Analyst',
    'Operations',
    'Product Manager',
    'Software Engineer',
  ],
} as const;

export function ResumeHero({
  section,
  className,
}: {
  section: Section;
  className?: string;
}) {
  const locale = section.locale === 'en' ? 'en' : 'zh';
  const isEnglish = locale === 'en';
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fileName, setFileName] = useState('');
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [showAmbientEffects, setShowAmbientEffects] = useState(false);

  useEffect(() => {
    const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const desktopQuery = window.matchMedia('(min-width: 768px)');
    const update = () => {
      setPrefersReducedMotion(reducedQuery.matches);
      setShowAmbientEffects(!reducedQuery.matches && desktopQuery.matches);
    };
    update();
    reducedQuery.addEventListener('change', update);
    desktopQuery.addEventListener('change', update);
    return () => {
      reducedQuery.removeEventListener('change', update);
      desktopQuery.removeEventListener('change', update);
    };
  }, []);

  async function upload(file?: File) {
    if (!file) return;
    setError('');
    setFileName(file.name);

    if (file.size > maxFileSize) {
      setError(isEnglish ? 'Maximum file size is 10MB.' : '文件不能超过 10MB。');
      return;
    }

    setBusy(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const response = await fetch('/api/resume/parse', {
        method: 'POST',
        body,
      });
      const payload = (await response.json()) as {
        code: number;
        message: string;
        data: ResumeExtractionResult;
      };
      if (!response.ok || payload.code !== 0) {
        throw new Error(payload.message || 'Resume parse failed');
      }
      if (!payload.data.text?.trim()) {
        throw new Error(isEnglish ? 'No readable text found.' : '没有识别到可用的简历文字。');
      }

      sessionStorage.setItem(
        storageKey,
        JSON.stringify({
          resumeText: payload.data.text,
          fileName: payload.data.fileName || file.name,
          extractionConfidence: payload.data.confidence,
          warnings: payload.data.warnings,
        })
      );
      router.push('/resume/diagnose');
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : '';
      setError(
        isEnglish
          ? message || 'Could not read this file. Please try again.'
          : /unsupported resume file type/i.test(message)
            ? '暂不支持此文件类型，请使用 PDF、DOCX 或文本文件。'
            : /too large|maximum size/i.test(message)
              ? '文件不能超过 10MB。'
              : '简历读取失败，请重试或粘贴简历文字。'
      );
      setBusy(false);
    }
  }

  function onInputChange(event: ChangeEvent<HTMLInputElement>) {
    void upload(event.target.files?.[0]);
    event.target.value = '';
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    void upload(event.dataTransfer.files[0]);
  }

  const uploadCopy = section.optimizer_copy ?? {};

  return (
    <section
      id={section.id}
      className={cn(
        'relative isolate overflow-hidden bg-[#080d19] pt-28 pb-24 text-white md:pt-36 md:pb-28',
        section.className,
        className
      )}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(#ffffff16_1px,transparent_1px)] [background-size:26px_26px] opacity-25 [mask-image:linear-gradient(to_bottom,black,transparent_90%)]" />
        {showAmbientEffects ? (
          <Particles
            className="absolute inset-0 opacity-45"
            quantity={20}
            size={0.45}
            staticity={90}
            ease={85}
            vx={0.02}
            vy={-0.05}
            color="#93c5fd"
          />
        ) : null}
        <div className="absolute -top-56 left-[12%] size-[38rem] rounded-full bg-blue-600/25 blur-[120px]" />
        <div className="absolute top-20 -right-40 size-[34rem] rounded-full bg-cyan-400/15 blur-[130px]" />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#080d19] to-transparent" />
      </div>

      <div className="container relative">
        <div className="grid min-w-0 items-center gap-14 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-12">
          <div className="relative z-10 max-w-xl">
            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-2 text-sm text-blue-100 shadow-[0_0_32px_rgba(59,130,246,0.12)] backdrop-blur">
              <Sparkles className="size-4 text-cyan-300" />
              <span>{section.label}</span>
            </div>

            <h1 className="max-w-2xl text-5xl leading-[1.08] font-semibold text-balance sm:text-6xl lg:text-[4.25rem]">
              {section.title}
              {section.subtitle ? (
                <span className="mt-3 block bg-gradient-to-r from-cyan-300 via-blue-300 to-violet-300 bg-clip-text text-4xl text-transparent sm:text-5xl lg:text-6xl">
                  {section.subtitle}
                </span>
              ) : null}
            </h1>

            <TypewriterRoleSubtitle
              locale={locale}
              reducedMotion={prefersReducedMotion}
            />

            <p className="mt-4 max-w-lg text-base leading-7 text-slate-300 sm:text-lg">
              {section.description}
            </p>

            <section className="mt-8 rounded-xl border border-white/15 bg-white/[0.06] p-4" aria-label={isEnglish ? 'Illustrative resume example' : '简历改写示例'}>
              <p className="text-xs font-semibold tracking-wide text-cyan-200 uppercase">
                {isEnglish ? 'Illustrative example · fictional data' : '示例 · 虚构数据'}
              </p>
              <p className="mt-2 text-xs text-slate-400">
                {isEnglish ? 'Target role and job description:' : '目标岗位与职位描述：'} {example.targetRole} · {example.jdText}
              </p>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-semibold text-slate-400">{isEnglish ? 'Original' : '原文'}</p>
                  <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-300">{example.original}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-cyan-200">{isEnglish ? 'Rewritten' : '改写后'}</p>
                  <p className="mt-1 text-sm leading-6 text-white">{example.rewritten}</p>
                </div>
              </div>
              <p className="mt-4 text-sm font-semibold text-cyan-200">
                {isEnglish ? 'Example match score' : '示例匹配分'}: {example.beforeScore} → {example.afterScore}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                {isEnglish ? 'Local deterministic diagnosis; not a hiring prediction.' : '本地规则诊断结果，不代表招聘结果。'}
              </p>
              <ul className="mt-3 space-y-1 text-xs text-slate-300">
                <li>{isEnglish ? 'Keyword: uses the SQL abbreviation.' : '关键词：使用 SQL 缩写。'}</li>
                <li>{isEnglish ? 'Job match: makes 数据分析 (data analysis) explicit.' : '岗位匹配：明确写出数据分析。'}</li>
                <li>{isEnglish ? 'Clarity: combines the actions and deliverable.' : '表达：合并行动与交付内容。'}</li>
              </ul>
            </section>

            <div
              onDragEnter={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragOver={(event) => event.preventDefault()}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node)) {
                  setDragging(false);
                }
              }}
              onDrop={onDrop}
              className={cn(
                'mt-8 rounded-xl border border-white/15 bg-white/[0.06] p-2 shadow-[0_24px_80px_rgba(0,0,0,0.26)] backdrop-blur-xl transition-colors',
                dragging && 'border-cyan-300 bg-cyan-300/10'
              )}
            >
              <input
                ref={inputRef}
                type="file"
                accept=".pdf,.docx,.txt,.md"
                onChange={onInputChange}
                className="sr-only"
                aria-label={isEnglish ? 'Upload your resume' : '上传简历'}
              />
              <div className="flex flex-col gap-3 rounded-lg border border-dashed border-white/20 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-cyan-400 text-white shadow-lg shadow-blue-500/25">
                    {busy ? (
                      <LoaderCircle className="size-5 animate-spin" />
                    ) : fileName ? (
                      <FileText className="size-5" />
                    ) : (
                      <UploadCloud className="size-5" />
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-white">
                      {busy
                        ? isEnglish
                          ? 'Reading your resume…'
                          : '正在读取简历…'
                        : fileName ||
                          uploadCopy.uploadTitle ||
                          (isEnglish ? 'Upload your resume' : '上传你的简历')}
                    </span>
                    <span className="mt-1 block text-xs text-slate-400">
                      {uploadCopy.uploadHint ||
                        (isEnglish
                          ? 'PDF, DOCX or text · up to 10MB'
                          : 'PDF、DOCX 或文本 · 最大 10MB')}
                    </span>
                  </span>
                </div>
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => inputRef.current?.click()}
                  className="h-11 shrink-0 bg-white px-5 font-semibold text-slate-950 hover:bg-cyan-50"
                >
                  {busy
                    ? isEnglish
                      ? 'Reading'
                      : '识别中'
                    : isEnglish
                      ? 'Choose file'
                      : '选择文件'}
                  {!busy && <ArrowRight className="size-4" />}
                </Button>
              </div>
              {error ? (
                <p role="alert" className="px-4 pt-3 pb-2 text-sm text-rose-300">
                  {error}
                </p>
              ) : null}
            </div>

            <div className="mt-4 space-y-1 text-xs leading-5 text-slate-400">
              <p>{isEnglish
                ? 'AI processing: the example configuration uses EvoLink; the code defaults to OpenRouter. The live configuration may differ. Scanned PDFs may also be sent for OCR.'
                : 'AI 处理：示例配置使用 EvoLink；代码默认使用 OpenRouter。线上配置可能不同。扫描版 PDF 也可能发送用于识别。'}</p>
              <p>{isEnglish
                ? 'Resume text is not saved to the application database; this tab holds your draft until the session ends. OCR may temporarily write page images on the server. Provider retention rules apply.'
                : '简历文本不写入应用数据库；草稿保存在本标签页至会话结束。OCR 可能在服务器临时保存页面图片。服务商留存规则另行适用。'}</p>
              <p>
                {isEnglish ? 'To request deletion, email ' : '如需请求删除，请联系 '}
                <a className="text-cyan-200 underline" href="mailto:support@resumefit.ai">support@resumefit.ai</a>
                {isEnglish ? '; browsers typically clear the session draft when this tab closes.' : '；浏览器通常会在关闭标签页时清除会话草稿。'}
              </p>
            </div>
          </div>

          <div className="relative min-w-0">
            <div aria-hidden className="absolute -inset-6 rounded-[2rem] bg-gradient-to-br from-blue-500/20 via-cyan-400/10 to-violet-500/20 blur-2xl" />
            <div className="relative rotate-0 transition-transform duration-700 ease-out lg:rotate-[1.25deg] lg:hover:rotate-0">
              <ResumeDemoAnimation
                locale={locale}
                showBorderBeam={showAmbientEffects}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function TypewriterRoleSubtitle({
  locale,
  reducedMotion,
}: {
  locale: 'zh' | 'en';
  reducedMotion: boolean;
}) {
  const roles = HERO_ROLES[locale];
  const [roleIndex, setRoleIndex] = useState(0);
  const [charCount, setCharCount] = useState<number>(roles[0].length);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setRoleIndex(0);
    setCharCount(roles[0].length);
    setDeleting(false);
  }, [locale, roles]);

  useEffect(() => {
    if (reducedMotion) return;

    const currentRole = roles[roleIndex];
    let delay = deleting ? 45 : 85;

    if (!deleting && charCount === currentRole.length) {
      delay = 1800;
    } else if (deleting && charCount === 0) {
      delay = 280;
    }

    const timer = window.setTimeout(() => {
      if (!deleting) {
        if (charCount < currentRole.length) {
          setCharCount((count) => count + 1);
        } else {
          setDeleting(true);
        }
      } else if (charCount > 0) {
        setCharCount((count) => count - 1);
      } else {
        setDeleting(false);
        setRoleIndex((index) => (index + 1) % roles.length);
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [charCount, deleting, reducedMotion, roleIndex, roles]);

  const prefix = locale === 'en' ? 'Tailored for:' : '适配方向：';
  const staticSummary = `${roles[0]} / ${roles[1]} / ${roles[2]}…`;
  const visibleText = roles[roleIndex].slice(0, charCount);

  return (
    <div className="mt-4 flex min-h-7 flex-wrap items-center gap-x-1.5 text-sm text-slate-300/90 sm:text-base">
      <span className="text-slate-400">{prefix}</span>
      <span className="sr-only">{roles.join(' / ')}</span>
      {reducedMotion ? (
        <span aria-hidden="true" className="font-medium text-cyan-200/90">
          {staticSummary}
        </span>
      ) : (
        <span
          aria-hidden="true"
          className="inline-flex items-center font-medium text-cyan-200/95"
        >
          <span>{visibleText}</span>
          <span className="ml-0.5 inline-block h-[1.05em] w-[2px] animate-pulse bg-cyan-300/80" />
        </span>
      )}
    </div>
  );
}
