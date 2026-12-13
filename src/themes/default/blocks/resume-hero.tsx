'use client';

import { ChangeEvent, DragEvent, useEffect, useRef, useState } from 'react';
import { ArrowRight, Play, Sparkles, UploadCloud } from 'lucide-react';

import { useRouter } from '@/core/i18n/navigation';
import { setPendingImport } from '@/shared/blocks/resume/import';
import { ResumeDemoAnimation } from '@/shared/blocks/resume';
import { Particles } from '@/shared/components/magicui/particles';
import { cn } from '@/shared/lib/utils';
import example from '@/shared/services/resume/homepage-example.json';
import { Section } from '@/shared/types/blocks/landing';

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

const KEYWORDS = {
  zh: ['OCR 识别', '关键词匹配', '逐行改写', '岗位对标'],
  en: ['OCR recognition', 'Keyword matching', 'Line-by-line rewriting', 'Job targeting'],
} as const;

/**
 * The MindCloud-style hero. In dark mode the gradient starts near-white at
 * the top, deepens through royal blue, and lands on pure black so it flows
 * into the black band below with no jump; text is dark on the light upper
 * zone and white on the deep lower zone for contrast. The light theme
 * speaks the same gradient language, a tone lighter. The file a visitor picks here is read on the upload page,
 * where every step is visible and correctable.
 */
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
  const depth = useRef(0);
  const [dragging, setDragging] = useState(false);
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

  function upload(file?: File) {
    if (!file) return;
    setPendingImport(file);
    router.push('/resume');
  }

  function onInputChange(event: ChangeEvent<HTMLInputElement>) {
    void upload(event.target.files?.[0]);
    event.target.value = '';
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    if (!Array.from(event.dataTransfer.types).includes('Files')) return;
    event.preventDefault();
    depth.current = 0;
    setDragging(false);
    void upload(event.dataTransfer.files[0]);
  }

  const uploadCopy = section.optimizer_copy ?? {};
  const keywords = KEYWORDS[locale];

  return (
    <>
      <section
        id={section.id}
        className={cn(
          'relative isolate overflow-hidden pt-28 pb-0 md:pt-36',
          section.className,
          className
        )}
      >
        {/* Dark: white top -> deep blue -> black. Light: pale blue -> white. */}
        <div
          aria-hidden
          className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,#eef3fb_0%,#d4e3f7_38%,#9dbfec_62%,#e9eff8_82%,#ffffff_96%)] dark:bg-[linear-gradient(180deg,#f2f6fd_0%,#d3e3f8_16%,#9dbfec_34%,#4a7fc4_52%,#123a7d_72%,#050b1d_88%,#000000_100%)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 hidden overflow-hidden dark:block"
        >
          <Particles
            className="absolute inset-0 opacity-40"
            quantity={20}
            size={0.45}
            staticity={90}
            ease={85}
            vx={0.02}
            vy={-0.05}
            color="#93c5fd"
          />
          <div className="absolute -top-56 left-[12%] size-[36rem] rounded-full bg-blue-500/25 blur-[130px]" />
          <div className="absolute top-16 -right-40 size-[30rem] rounded-full bg-cyan-400/15 blur-[130px]" />
        </div>

        <div className="container relative">
          <div className="grid min-w-0 items-center gap-12 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:gap-10">
            <div className="relative z-10 max-w-xl">
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-blue-200/70 bg-white/70 px-3.5 py-2 text-sm text-blue-900 shadow-sm backdrop-blur dark:border-blue-200/80 dark:bg-white/60 dark:text-blue-950">
                <Sparkles className="size-4 text-cyan-600 dark:text-cyan-700" aria-hidden="true" />
                <span>{section.label}</span>
              </div>

              <h1 className="text-4xl leading-[1.1] font-semibold text-slate-900 text-balance sm:text-5xl lg:text-[3.4rem] dark:text-slate-950">
                {section.title}
                {section.subtitle ? (
                  <span className="mt-2 block bg-gradient-to-r from-blue-700 via-cyan-600 to-blue-500 bg-clip-text text-3xl text-transparent sm:text-4xl lg:text-[2.6rem] dark:from-blue-800 dark:via-cyan-700 dark:to-blue-600">
                    {section.subtitle}
                  </span>
                ) : null}
              </h1>

              <TypewriterRoleSubtitle
                locale={locale}
                reducedMotion={prefersReducedMotion}
              />

              <p className="mt-4 max-w-lg text-base leading-7 text-slate-600 sm:text-lg dark:text-slate-800">
                {section.description}
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="inline-flex h-12 items-center gap-2 rounded-full bg-slate-900 px-6 text-base font-semibold text-white shadow-lg shadow-slate-900/15 transition hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 focus-visible:outline-none dark:bg-slate-950 dark:text-white dark:shadow-black/30 dark:hover:bg-slate-800"
                >
                  <UploadCloud className="size-5" aria-hidden="true" />
                  {uploadCopy.uploadTitle || (isEnglish ? 'Upload resume' : '上传简历')}
                </button>
                <button
                  type="button"
                  onClick={() => router.push('/resume?example=1')}
                  className="inline-flex h-12 items-center gap-2 rounded-full border border-slate-300 bg-white/50 px-6 text-base font-medium text-slate-700 backdrop-blur transition hover:bg-white focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 focus-visible:outline-none dark:border-slate-400/70 dark:bg-white/60 dark:text-slate-900 dark:hover:bg-white/85"
                >
                  <Play className="size-4" aria-hidden="true" />
                  {isEnglish ? 'Try the example resume' : '用示例简历试试'}
                </button>
              </div>

              <div
                onDragEnter={(event) => {
                  if (!Array.from(event.dataTransfer.types).includes('Files')) return;
                  event.preventDefault();
                  depth.current += 1;
                  setDragging(true);
                }}
                onDragOver={(event) => {
                  if (Array.from(event.dataTransfer.types).includes('Files')) {
                    event.preventDefault();
                  }
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node)) {
                    depth.current = 0;
                    setDragging(false);
                  }
                }}
                onDrop={onDrop}
                className={cn(
                  'mt-5 rounded-2xl border border-dashed p-4 backdrop-blur transition-colors',
                  'border-slate-300/80 bg-white/60 focus-within:ring-2 focus-within:ring-blue-600/60',
                  'dark:border-white/35 dark:bg-slate-950/35',
                  dragging && 'border-blue-500 bg-blue-50/80 dark:border-cyan-200 dark:bg-cyan-300/20'
                )}
              >
                <input
                  ref={inputRef}
                  type="file"
                  accept=".pdf,.docx,.png,.jpg,.jpeg,.webp,.bmp,.txt,.md"
                  onChange={onInputChange}
                  className="sr-only"
                  aria-label={isEnglish ? 'Upload your resume' : '上传简历'}
                />
                <div className="flex items-center gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-cyan-400 text-white shadow-md shadow-blue-500/25">
                    <UploadCloud className="size-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 text-sm">
                    <span className="block font-medium text-slate-800 dark:text-white">
                      {uploadCopy.uploadTitle ||
                        (isEnglish ? 'Drop your resume here' : '拖拽简历到这里，或点击选择')}
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-100">
                      {isEnglish
                        ? 'PDF, DOCX, image or text · up to 10MB · scanned PDFs are read with OCR'
                        : 'PDF、DOCX、图片或文本 · 最大 10MB · 扫描件自动 OCR'}
                    </span>
                  </span>
                  <ArrowRight
                    className="ml-auto size-4 shrink-0 text-slate-400 dark:text-slate-300"
                    aria-hidden="true"
                  />
                </div>
              </div>

              <div className="mt-4 space-y-1 text-xs leading-5 text-slate-500 dark:rounded-xl dark:bg-slate-950/45 dark:p-3 dark:text-slate-100 dark:backdrop-blur">
                <p>{isEnglish
                  ? 'AI processing: the example configuration uses EvoLink; the code defaults to OpenRouter. The live configuration may differ. Scanned PDFs may also be sent for OCR.'
                  : 'AI 处理：示例配置使用 EvoLink；代码默认使用 OpenRouter。线上配置可能不同。扫描版 PDF 也可能发送用于识别。'}</p>
                <p>{isEnglish
                  ? 'Resume text is not saved to the application database; this tab holds your draft until the session ends. OCR may temporarily write page images on the server. Provider retention rules apply.'
                  : '简历文本不写入应用数据库；草稿保存在本标签页至会话结束。OCR 可能在服务器临时保存页面图片。服务商留存规则另行适用。'}</p>
                <p>
                  {isEnglish ? 'To request deletion, email ' : '如需请求删除，请联系 '}
                  <a className="text-blue-700 underline dark:text-cyan-200" href="mailto:support@resumefit.ai">support@resumefit.ai</a>
                  {isEnglish ? '; browsers typically clear the session draft when this tab closes.' : '；浏览器通常会在关闭标签页时清除会话草稿。'}
                </p>
              </div>
            </div>

            <div className="relative min-w-0 pb-10">
              <div
                aria-hidden
                className="absolute -inset-4 rounded-[2rem] bg-gradient-to-br from-blue-400/25 via-cyan-300/15 to-violet-400/20 blur-2xl dark:from-blue-500/25 dark:via-cyan-400/10 dark:to-violet-500/20"
              />
              <div className="relative transition-transform duration-700 ease-out lg:rotate-[1.25deg] lg:hover:rotate-0">
                <ResumeDemoAnimation locale={locale} showBorderBeam={showAmbientEffects} />
              </div>
              <p className="relative mt-3 text-center text-xs text-slate-500 dark:text-slate-100">
                {isEnglish
                  ? `Illustrative example · fictional data · local deterministic score ${example.beforeScore} → ${example.afterScore}`
                  : `示例 · 虚构数据 · 本地规则诊断 ${example.beforeScore} → ${example.afterScore}`}
              </p>
            </div>
          </div>
        </div>

        {/* Keyword horizon: transparent in dark mode so the gradient reaches black. */}
        <div className="relative border-t border-slate-100 bg-white/80 py-5 dark:border-white/10 dark:bg-transparent">
          <ul className="container flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm font-medium text-slate-600 dark:text-slate-100">
            {keywords.map((keyword, index) => (
              <li key={keyword} className="flex items-center gap-6">
                {index > 0 ? (
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-400">
                    ·
                  </span>
                ) : null}
                {keyword}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Below the horizon: the pure-black band. */}
      <div className="bg-black py-10 text-center">
        <p className="container text-lg font-medium text-white sm:text-xl">
          {isEnglish
            ? 'Diagnosis is not a score. It tells you which line to change.'
            : '诊断不是打分，是告诉你改哪一行'}
        </p>
      </div>
    </>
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
    <div className="mt-4 flex min-h-7 flex-wrap items-center gap-x-1.5 text-sm text-slate-500 sm:text-base dark:text-slate-800">
      <span className="text-slate-400 dark:text-slate-700">{prefix}</span>
      <span className="sr-only">{roles.join(' / ')}</span>
      {reducedMotion ? (
        <span aria-hidden="true" className="font-medium text-blue-700 dark:text-slate-950">
          {staticSummary}
        </span>
      ) : (
        <span
          aria-hidden="true"
          className="inline-flex items-center font-medium text-blue-700 dark:text-slate-950"
        >
          <span>{visibleText}</span>
          <span className="ml-0.5 inline-block h-[1.05em] w-[2px] animate-pulse bg-blue-400/80 dark:bg-blue-700/80" />
        </span>
      )}
    </div>
  );
}
