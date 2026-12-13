'use client';

import { useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Check,
  FileImage,
  FileText,
  FileType,
  Languages,
  Loader2,
  Minus,
  Pencil,
  RotateCcw,
  X,
} from 'lucide-react';

import { Button } from '@/shared/components/ui/button';
import { Textarea } from '@/shared/components/ui/textarea';
import { cn } from '@/shared/lib/utils';
import { buildReviewMarks } from '@/shared/services/resume-import/text';
import {
  RESUME_IMPORT_LANGS,
  RESUME_IMPORT_MAX_OCR_PAGES,
  RESUME_IMPORT_MAX_PDF_PAGES,
} from '@/shared/services/resume-import/types';

import {
  fill,
  getImportCopy,
  IMPORT_STAGE_ORDER,
  type ImportCopy,
} from './import-copy';
import type {
  ImportFailure,
  ImportRunner,
  ResumeImportPageState,
  ResumeImportSnapshot,
} from './import-runner';
import { formatFileSize } from './resume-import-dropzone';

/** Lines shown in the preview before the reader asks for the rest. */
const PREVIEW_LINES = 80;
/** Text-only PDFs above this many pages start collapsed; a wall of chips is noise. */
const COLLAPSE_ABOVE = 8;
const LOW_PAGE_CONFIDENCE = 70;

function failureMessage(failure: ImportFailure, copy: ImportCopy) {
  return copy.errors[failure.reason] ?? copy.unknownError;
}

/** What else to try, beyond pressing "retry". */
function suggestionFor(failure: ImportFailure, copy: ImportCopy) {
  const { reason, stage } = failure;
  if (reason === 'network' || reason === 'http' || reason === 'ocr_busy') {
    return '';
  }
  if (reason.startsWith('ocr_') || stage === 'ocr') return copy.suggestions.ocr;
  if (reason.startsWith('pdf_') || reason === 'not_a_pdf') {
    return copy.suggestions.pdf;
  }
  return copy.suggestions.file;
}

function ImportHeader({
  snapshot,
  copy,
  running,
  onCancel,
}: {
  snapshot: ResumeImportSnapshot;
  copy: ImportCopy;
  running: boolean;
  onCancel: () => void;
}) {
  const kindIcon =
    snapshot.kind === 'image' ? (
      <FileImage className="size-5" />
    ) : snapshot.kind === 'document' || snapshot.kind === 'text' ? (
      <FileType className="size-5" />
    ) : (
      <FileText className="size-5" />
    );
  const scanning =
    running && snapshot.stage === 'ocr' && snapshot.pages.length > 0;

  return (
    <div className="flex items-start gap-3">
      <span
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200"
      >
        {kindIcon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold" title={snapshot.fileName}>
          {snapshot.fileName}
        </p>
        <p className="text-muted-foreground mt-0.5 text-xs">
          {[snapshot.kind ? copy.kinds[snapshot.kind] : '', formatFileSize(snapshot.fileSize)]
            .concat(
              snapshot.totalPages > 1
                ? [fill(copy.pageCount, { count: snapshot.totalPages })]
                : []
            )
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
      {running ? (
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-800 dark:border-blue-500/30 dark:bg-blue-950/40 dark:text-blue-200">
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          {scanning ? copy.scanningBadge : copy.stages[snapshot.stage]}
        </span>
      ) : null}
      {running ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="-mt-1 -mr-1 shrink-0"
          aria-label={copy.cancelImport}
          onClick={onCancel}
        >
          <X className="size-4" />
        </Button>
      ) : null}
    </div>
  );
}

function Stepper({
  snapshot,
  copy,
}: {
  snapshot: ResumeImportSnapshot;
  copy: ImportCopy;
}) {
  return (
    <ol className="flex" aria-label={copy.stepsLabel}>
      {IMPORT_STAGE_ORDER.map((stage, index) => {
        const status = snapshot.stages[stage];
        const previousDone =
          index > 0 && snapshot.stages[IMPORT_STAGE_ORDER[index - 1]] === 'done';
        const idle = status === 'pending' || status === 'skipped';
        return (
          <li
            key={stage}
            aria-current={status === 'running' ? 'step' : undefined}
            className="relative flex-1 text-center"
          >
            {index > 0 ? (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute top-3.5 right-[calc(50%+1.125rem)] left-0 h-px',
                  previousDone
                    ? 'bg-emerald-600 dark:bg-emerald-400'
                    : 'bg-border'
                )}
              />
            ) : null}
            <span
              className={cn(
                'relative mx-auto flex size-7 items-center justify-center rounded-full border text-xs font-semibold',
                status === 'done' &&
                  'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-400 dark:bg-emerald-400 dark:text-slate-950',
                status === 'running' &&
                  'border-blue-600 bg-blue-600 text-white dark:border-blue-400 dark:bg-blue-400 dark:text-slate-950',
                status === 'failed' &&
                  'border-red-600 bg-red-600 text-white dark:border-red-500 dark:bg-red-500 dark:text-slate-950',
                idle && 'text-muted-foreground border-dashed'
              )}
            >
              {status === 'done' ? (
                <Check className="size-4" aria-hidden="true" />
              ) : status === 'running' ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : status === 'failed' ? (
                <X className="size-4" aria-hidden="true" />
              ) : status === 'skipped' ? (
                <Minus className="size-4" aria-hidden="true" />
              ) : (
                index + 1
              )}
            </span>
            <span
              className={cn(
                'mt-1.5 block text-xs leading-tight sm:text-sm',
                status === 'running' ? 'font-semibold' : undefined,
                status === 'skipped' && 'text-muted-foreground'
              )}
            >
              {copy.stages[stage]}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function runningHint(snapshot: ResumeImportSnapshot, copy: ImportCopy) {
  if (snapshot.stage === 'read' && snapshot.uploadRatio > 0) {
    return fill(copy.uploadPercent, {
      percent: Math.round(snapshot.uploadRatio * 100),
    });
  }
  if (snapshot.stage === 'ocr') {
    const pages = snapshot.pages.filter((page) => page.needsOcr);
    const done = pages.filter((page) => page.status === 'done').length;
    const current = pages.find((page) => page.status === 'running');
    return fill(copy.ocrPageHint, {
      page: current?.page ?? Math.min(done + 1, pages.length),
      total: pages.length,
    });
  }
  return copy.stageHints[snapshot.stage];
}

function Progress({
  snapshot,
  copy,
}: {
  snapshot: ResumeImportSnapshot;
  copy: ImportCopy;
}) {
  const running = snapshot.status === 'running';
  return (
    <div className="space-y-2">
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={snapshot.progress}
        aria-label={copy.stepsLabel}
        className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/10"
      >
        <div
          className={cn(
            'h-full rounded-full bg-blue-600 transition-[width] duration-300 ease-out dark:bg-blue-400',
            snapshot.status === 'failed' && 'bg-red-600 dark:bg-red-400'
          )}
          style={{ width: `${snapshot.progress}%` }}
        />
      </div>
      {running ? (
        <p role="status" aria-live="polite" className="text-muted-foreground text-sm">
          {runningHint(snapshot, copy)}
        </p>
      ) : null}
    </div>
  );
}

/** A small text button inside a page chip. */
function PageAction({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-xs text-blue-700 decoration-blue-300 underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring dark:text-blue-300 dark:decoration-blue-700"
    >
      {children}
    </button>
  );
}

function PageChip({
  page,
  overLimit,
  copy,
  interactive,
  onForceOcr,
  onRetry,
  onSkip,
}: {
  page: ResumeImportPageState;
  overLimit: boolean;
  copy: ImportCopy;
  /** In review or after a failure a page can be sent to OCR again. */
  interactive: boolean;
  onForceOcr: () => void;
  onRetry: () => void;
  onSkip: () => void;
}) {
  const low =
    page.source === 'ocr' && (page.confidence ?? 100) < LOW_PAGE_CONFIDENCE;
  let source = copy.pagePending;
  if (page.status === 'running') source = copy.pageFromOcr;
  else if (page.status === 'failed') source = copy.pageFailed;
  else if (page.status === 'skipped') {
    source = overLimit ? copy.overLimitPage : copy.pageSkipped;
  } else if (page.source === 'ocr') {
    source = `${copy.pageFromOcr}${
      page.confidence === null ? '' : ` · ${page.confidence}%`
    }`;
  } else source = copy.pageFromText;

  const icon =
    page.status === 'running' ? (
      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
    ) : page.status === 'done' ? (
      <Check className="size-3.5" aria-hidden="true" />
    ) : page.status === 'failed' ? (
      <X className="size-3.5" aria-hidden="true" />
    ) : (
      <Minus className="size-3.5" aria-hidden="true" />
    );

  const idle = page.status === 'pending' || page.status === 'skipped';
  const rereadable = low || (page.status === 'skipped' && !overLimit);

  return (
    <li
      className={cn(
        'flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border bg-background px-2.5 py-1.5 text-xs',
        page.status === 'failed' &&
          'border-red-300 bg-red-50 dark:border-red-500/40 dark:bg-red-950/30',
        low && 'border-amber-300 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-950/30',
        page.status === 'running' &&
          'border-blue-400 bg-blue-50 dark:border-blue-500/50 dark:bg-blue-950/40',
        idle && 'border-dashed'
      )}
    >
      <span className="font-medium">{fill(copy.page, { page: page.page })}</span>
      <span
        className={cn(
          'inline-flex items-center gap-1',
          idle
            ? 'text-muted-foreground'
            : low
              ? 'text-amber-800 dark:text-amber-300'
              : page.status === 'failed'
                ? 'text-red-800 dark:text-red-300'
                : 'text-emerald-700 dark:text-emerald-400'
        )}
        title={low ? copy.lowPageConfidence : undefined}
      >
        {icon}
        {source}
      </span>
      {interactive ? (
        <span className="ml-auto flex flex-wrap gap-x-2">
          {page.status === 'done' && page.source === 'text' ? (
            <PageAction onClick={onForceOcr}>{copy.useOcr}</PageAction>
          ) : null}
          {rereadable ? (
            <PageAction onClick={onRetry}>{copy.reOcr}</PageAction>
          ) : null}
          {page.status === 'failed' ? (
            <>
              <PageAction onClick={onRetry}>{copy.retryPage}</PageAction>
              <PageAction onClick={onSkip}>{copy.skipPage}</PageAction>
            </>
          ) : null}
        </span>
      ) : null}
    </li>
  );
}

function PageList({
  snapshot,
  copy,
  interactive,
  runner,
}: {
  snapshot: ResumeImportSnapshot;
  copy: ImportCopy;
  interactive: boolean;
  runner: ImportRunner;
}) {
  const [expanded, setExpanded] = useState(false);
  const { pages } = snapshot;
  // The limit always drops the last of the pages that need OCR.
  const needsOcr = pages.filter((page) => page.needsOcr);
  const overLimit = new Set(
    needsOcr.slice(Math.max(0, needsOcr.length - snapshot.ocrOverLimit)).map(
      (page) => page.page
    )
  );
  const collapsible =
    !needsOcr.length && pages.length > COLLAPSE_ABOVE && snapshot.status === 'review';

  if (!pages.length) return null;
  if (collapsible && !expanded) {
    return (
      <p className="flex flex-wrap items-center gap-x-3 text-sm">
        <span className="text-muted-foreground">
          {fill(copy.pagesSummary, { count: pages.length })}
        </span>
        <PageAction onClick={() => setExpanded(true)}>{copy.showPages}</PageAction>
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <ul
        aria-label={fill(copy.pageCount, { count: pages.length })}
        className="flex flex-wrap gap-2"
      >
        {pages.map((page) => (
          <PageChip
            key={page.page}
            page={page}
            overLimit={overLimit.has(page.page)}
            copy={copy}
            interactive={interactive}
            onForceOcr={() => void runner.forceOcr(page.page)}
            onRetry={() => void runner.retryPage(page.page)}
            onSkip={() => runner.skipPage(page.page)}
          />
        ))}
      </ul>
      {collapsible ? (
        <PageAction onClick={() => setExpanded(false)}>{copy.hidePages}</PageAction>
      ) : null}
    </div>
  );
}

function FailureCard({
  failure,
  copy,
  onRetry,
  onDismiss,
  onPasteInstead,
}: {
  failure: ImportFailure;
  copy: ImportCopy;
  onRetry: () => void;
  onDismiss: () => void;
  onPasteInstead: () => void;
}) {
  const suggestion = suggestionFor(failure, copy);
  return (
    <div
      role="alert"
      className="rounded-lg border border-red-200 bg-red-50 p-4 dark:border-red-900/60 dark:bg-red-950/30"
    >
      <div className="flex gap-3">
        <AlertTriangle
          className="mt-0.5 size-5 shrink-0 text-red-700 dark:text-red-400"
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="font-semibold text-red-900 dark:text-red-100">
            {failureMessage(failure, copy)}
          </p>
          {failure.page ? (
            <p className="text-sm text-red-800 dark:text-red-200">
              {fill(copy.page, { page: failure.page })}
            </p>
          ) : null}
          {suggestion ? (
            <p className="text-sm text-red-800 dark:text-red-200">{suggestion}</p>
          ) : null}
          {failure.reason === 'ocr_busy' && failure.retryAfterMs ? (
            <p className="text-sm text-red-800 dark:text-red-200">
              {fill(copy.retryIn, {
                seconds: Math.max(1, Math.ceil(failure.retryAfterMs / 1000)),
              })}
            </p>
          ) : null}
          {failure.detail ? (
            <details className="text-xs text-red-800 dark:text-red-200">
              <summary className="cursor-pointer">{copy.detailLabel}</summary>
              <code className="mt-1 block font-mono break-all">{failure.detail}</code>
            </details>
          ) : null}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {failure.retryable ? (
          <Button type="button" size="sm" onClick={onRetry}>
            {copy.retryStage}
          </Button>
        ) : null}
        <Button type="button" size="sm" variant="outline" onClick={onDismiss}>
          {copy.changeFile}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onPasteInstead}>
          {copy.pasteInstead}
        </Button>
      </div>
    </div>
  );
}

function MarkedLine({
  line,
  pattern,
  kinds,
}: {
  line: string;
  pattern: RegExp;
  kinds: Map<string, 'low' | 'number'>;
}) {
  // The capturing group keeps matched tokens at odd indexes.
  const pieces = line.split(pattern);
  return (
    <>
      {pieces.map((piece, index) => {
        if (index % 2 === 0) return <span key={index}>{piece}</span>;
        return kinds.get(piece) === 'number' ? (
          <span
            key={index}
            className="decoration-current/50 underline decoration-dotted underline-offset-4"
          >
            {piece}
          </span>
        ) : (
          <mark
            key={index}
            className="rounded-xs bg-amber-100 px-0.5 text-inherit decoration-amber-600 underline decoration-wavy underline-offset-4 dark:bg-amber-400/20 dark:decoration-amber-400"
          >
            {piece}
          </mark>
        );
      })}
    </>
  );
}

function ReviewBody({
  sections,
  pattern,
  kinds,
}: {
  sections: ResumeImportSnapshot['structure']['sections'];
  pattern: RegExp;
  kinds: Map<string, 'low' | 'number'>;
}) {
  return (
    <div className="space-y-4">
      {sections.map((section, index) => (
        <section key={index}>
          {section.heading ? (
            <p className="text-muted-foreground mb-1.5 flex items-center gap-1.5 text-xs font-semibold tracking-wide">
              <span
                aria-hidden="true"
                className="size-1.5 shrink-0 rounded-full bg-blue-500"
              />
              {section.heading}
            </p>
          ) : null}
          <ul className="space-y-1">
            {section.lines.map((line, lineIndex) => (
              <li
                key={lineIndex}
                className="text-sm leading-6 break-words whitespace-pre-wrap"
              >
                <MarkedLine line={line} pattern={pattern} kinds={kinds} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** The lines of the first PREVIEW_LINES, grouped as in the text. */
function firstLines(sections: ResumeImportSnapshot['structure']['sections'], limit: number) {
  const result: ResumeImportSnapshot['structure']['sections'] = [];
  let used = 0;
  for (const section of sections) {
    if (used >= limit) break;
    const lines = section.lines.slice(0, limit - used);
    used += lines.length;
    result.push({ heading: section.heading, lines });
  }
  return result;
}

function reviewNotes(snapshot: ResumeImportSnapshot, copy: ImportCopy) {
  const notes: string[] = [];
  if (snapshot.notes.includes('truncated')) {
    notes.push(
      fill(copy.truncatedNote, { total: snapshot.totalPages, max: RESUME_IMPORT_MAX_PDF_PAGES })
    );
  }
  if (snapshot.notes.includes('ocr_skipped')) {
    notes.push(
      fill(copy.skippedNote, {
        count: snapshot.ocrOverLimit,
        max: RESUME_IMPORT_MAX_OCR_PAGES,
      })
    );
  }
  if (snapshot.notes.includes('ocr_unavailable')) notes.push(copy.ocrOffNote);
  const skippedByUser =
    snapshot.pages.filter((page) => page.status === 'skipped').length -
    snapshot.ocrOverLimit;
  if (skippedByUser > 0) {
    notes.push(fill(copy.pageSkippedNote, { count: skippedByUser }));
  }
  return notes;
}

function Review({
  snapshot,
  runner,
  copy,
  confirmLabel,
  onConfirm,
  onDismiss,
  onPasteInstead,
}: {
  snapshot: ResumeImportSnapshot;
  runner: ImportRunner;
  copy: ImportCopy;
  confirmLabel: string;
  onConfirm: () => void;
  onDismiss: () => void;
  onPasteInstead: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [showAll, setShowAll] = useState(false);
  // Numbers deserve a second look only when a scan produced them.
  const fromOcr = snapshot.pages.some((page) => page.source === 'ocr');

  const marks = useMemo(
    () =>
      buildReviewMarks(snapshot.text, snapshot.lowConfidence, {
        markNumbers: fromOcr,
      }),
    [snapshot.text, snapshot.lowConfidence, fromOcr]
  );
  const { pattern, kinds } = useMemo(() => {
    const map = new Map<string, 'low' | 'number'>();
    for (const mark of marks) if (!map.has(mark.token)) map.set(mark.token, mark.kind);
    const tokens = [...map.keys()]
      .sort((a, b) => b.length - a.length)
      .map((token) => token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return {
      kinds: map,
      // Never matches: the plain-text path for a file with nothing to mark.
      pattern: tokens.length ? new RegExp(`(${tokens.join('|')})`, 'g') : /$^/g,
    };
  }, [marks]);

  const { sections, lineCount, headings } = snapshot.structure;
  const limited = !showAll && lineCount > PREVIEW_LINES;
  const lowCount = marks.filter((mark) => mark.kind === 'low').length;
  const hasNumbers = fromOcr && marks.some((mark) => mark.kind === 'number');
  const needsOcr = snapshot.pages.some((page) => page.needsOcr);
  const notes = reviewNotes(snapshot, copy);
  const empty = !snapshot.text.trim();
  // Re-reading a page rebuilds the text, which would drop the user's corrections.
  const pageActions = !editing && !snapshot.edited;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold">{copy.reviewTitle}</h3>
        {snapshot.source ? (
          <span className="rounded-full border px-2.5 py-0.5 text-xs">
            {copy.source[snapshot.source]}
          </span>
        ) : null}
        {snapshot.ocrConfidence !== null ? (
          <span
            className={cn(
              'rounded-full border px-2.5 py-0.5 text-xs',
              snapshot.ocrConfidence < LOW_PAGE_CONFIDENCE
                ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-200'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-950/30 dark:text-emerald-200'
            )}
          >
            {fill(copy.confidence, { value: snapshot.ocrConfidence })}
          </span>
        ) : null}
        {snapshot.durationMs ? (
          <span className="text-muted-foreground text-xs">
            {fill(copy.duration, {
              seconds: Math.max(1, Math.round(snapshot.durationMs / 1000)),
            })}
          </span>
        ) : null}
      </div>

      <PageList
        snapshot={snapshot}
        copy={copy}
        interactive={pageActions}
        runner={runner}
      />

      {notes.length ? (
        <ul className="list-disc space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 pr-3 pl-7 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/25 dark:text-amber-100">
          {notes.map((note, index) => (
            <li key={index}>{note}</li>
          ))}
        </ul>
      ) : null}
      {empty ? (
        <p role="alert" className="text-sm text-red-800 dark:text-red-300">
          {copy.emptyText} {copy.suggestions.paste}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-lg border">
        <div className="flex flex-wrap items-center gap-2 border-b bg-slate-50 px-3 py-2 dark:bg-white/5">
          <span className="text-muted-foreground min-w-0 flex-1 text-xs">
            {headings.length
              ? fill(copy.outline, { sections: headings.length, lines: lineCount })
              : copy.outlineMissing}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-pressed={editing}
            disabled={empty}
            onClick={() => {
              if (!editing) setDraft(snapshot.text);
              setEditing((value) => !value);
            }}
          >
            {editing ? (
              <Check className="size-4" aria-hidden="true" />
            ) : (
              <Pencil className="size-4" aria-hidden="true" />
            )}
            {editing ? copy.finishEdit : copy.edit}
          </Button>
        </div>
        {editing ? (
          <label className="block">
            <span className="sr-only">{copy.editLabel}</span>
            <Textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              spellCheck={false}
              className="min-h-64 resize-y rounded-none border-0 bg-background font-mono text-sm focus-visible:ring-inset"
            />
          </label>
        ) : (
          <div className="max-h-96 overflow-y-auto p-3">
            <ReviewBody
              sections={limited ? firstLines(sections, PREVIEW_LINES) : sections}
              pattern={pattern}
              kinds={kinds}
            />
            {limited ? (
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className="text-blue-700 mt-2 rounded-xs text-sm underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring dark:text-blue-300"
              >
                {fill(copy.showAllLines, { count: lineCount })}
              </button>
            ) : null}
          </div>
        )}
      </div>

      {editing ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            onClick={() => {
              runner.setText(draft);
              setEditing(false);
            }}
          >
            {copy.finishEdit}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setEditing(false)}
          >
            {copy.cancel}
          </Button>
        </div>
      ) : null}

      {lowCount > 0 || hasNumbers ? (
        <div className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          {lowCount > 0 ? (
            <span className="inline-flex items-center gap-1.5">
              <mark
                aria-hidden="true"
                className="bg-amber-100 px-1 text-inherit decoration-amber-600 underline decoration-wavy underline-offset-4 dark:bg-amber-400/20 dark:decoration-amber-400"
              >
                {copy.legendLow}
              </mark>
              <span aria-hidden="true">× {lowCount}</span>
              <span className="sr-only">: {lowCount}</span>
            </span>
          ) : null}
          {hasNumbers ? (
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="decoration-current underline decoration-dotted underline-offset-4"
              >
                00
              </span>
              {copy.legendNumber}
            </span>
          ) : null}
        </div>
      ) : null}

      {needsOcr ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Languages
            className="text-muted-foreground size-4"
            aria-hidden="true"
          />
          <span id="resume-import-lang" className="text-muted-foreground">
            {copy.language}
          </span>
          <div
            role="radiogroup"
            aria-labelledby="resume-import-lang"
            className="inline-flex rounded-md border p-0.5"
          >
            {RESUME_IMPORT_LANGS.map((lang) => {
              const active = lang === snapshot.lang;
              return (
                <button
                  key={lang}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={!pageActions}
                  title={snapshot.langAutomatic && active ? copy.languages.auto : undefined}
                  onClick={() => {
                    if (active) return;
                    runner.setLang(lang);
                    void runner.reOcr();
                  }}
                  className={cn(
                    'h-7 rounded-xs px-2.5 text-xs font-medium transition outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
                    active
                      ? 'bg-blue-600 text-white dark:bg-blue-500 dark:text-slate-950'
                      : 'hover:bg-accent hover:text-accent-foreground'
                  )}
                >
                  {copy.languages[lang]}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {snapshot.edited ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">{copy.editedNote}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={runner.resetText}
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            {copy.undoEdit}
          </Button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 border-t pt-4">
        <Button type="button" variant="ghost" size="sm" onClick={onDismiss}>
          {copy.changeFile}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onPasteInstead}
        >
          {copy.pasteInstead}
        </Button>
        <Button
          type="button"
          className="ml-auto"
          disabled={empty || editing}
          onClick={onConfirm}
        >
          {confirmLabel}
        </Button>
      </div>
    </div>
  );
}

/**
 * Everything that happens after a file is chosen: staged progress, per-page
 * status, the reason when it fails, and the recognized text to correct.
 */
export function ResumeImportFlow({
  snapshot,
  runner,
  locale,
  confirmLabel,
  onConfirm,
  onDismiss,
  onPasteInstead,
}: {
  snapshot: ResumeImportSnapshot;
  runner: ImportRunner;
  locale: 'zh' | 'en';
  /** "Start the diagnosis" on the upload page, "use this text" elsewhere. */
  confirmLabel: string;
  onConfirm: () => void;
  /** Back to the empty state, to choose another file. */
  onDismiss: () => void;
  onPasteInstead: () => void;
}) {
  const copy = getImportCopy(locale);
  const running = snapshot.status === 'running';
  const inReview = snapshot.status === 'review';
  // Page chips belong next to the review title, where their actions live.
  const showPages = snapshot.pages.length > 0 && !inReview;

  return (
    <section
      aria-label={copy.flowLabel}
      className="space-y-5 rounded-xl border bg-card p-4 shadow-sm sm:p-5"
    >
      <ImportHeader
        snapshot={snapshot}
        copy={copy}
        running={running}
        onCancel={runner.cancel}
      />
      <Stepper snapshot={snapshot} copy={copy} />
      {!inReview ? <Progress snapshot={snapshot} copy={copy} /> : null}
      {showPages ? (
        <PageList
          snapshot={snapshot}
          copy={copy}
          interactive={snapshot.status === 'failed'}
          runner={runner}
        />
      ) : null}

      {snapshot.status === 'failed' && snapshot.error ? (
        <FailureCard
          failure={snapshot.error}
          copy={copy}
          onRetry={() => void runner.retry()}
          onDismiss={onDismiss}
          onPasteInstead={onPasteInstead}
        />
      ) : null}

      {snapshot.status === 'cancelled' ? (
        <div
          role="status"
          className="flex flex-wrap items-center gap-2 rounded-lg border bg-background p-3 text-sm"
        >
          <span className="flex-1 basis-48">{copy.errors.cancelled}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void runner.retry()}
          >
            {copy.continueImport}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={onDismiss}
          >
            {copy.changeFile}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={onPasteInstead}
          >
            {copy.pasteInstead}
          </Button>
        </div>
      ) : null}

      {inReview ? (
        <Review
          snapshot={snapshot}
          runner={runner}
          copy={copy}
          confirmLabel={confirmLabel}
          onConfirm={onConfirm}
          onDismiss={onDismiss}
          onPasteInstead={onPasteInstead}
        />
      ) : null}

      <p className="text-muted-foreground text-xs leading-5">{copy.privacy}</p>
    </section>
  );
}
