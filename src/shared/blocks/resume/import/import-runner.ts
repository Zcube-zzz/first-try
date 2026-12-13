/**
 * The import state machine: read the file, extract text page by page, OCR the
 * pages without a text layer, then organize the result for review.
 *
 * No React and no DOM beyond `File`; the API is injected, so the whole flow
 * (failures, retries, per-page overrides) is tested in Node. The browser may
 * import only `resume-import/text`, `types` and `file-kind`; the rest of that
 * folder needs Node.
 */

import { detectFileKind } from '@/shared/services/resume-import/file-kind';
import {
  mergeImportedPages,
  structureResumeText,
  type ResumeStructure,
} from '@/shared/services/resume-import/text';
import {
  RESUME_IMPORT_MAX_BYTES,
  type ResumeImportFileKind,
  type ResumeImportInspection,
  type ResumeImportLang,
} from '@/shared/services/resume-import/types';

import {
  ImportRequestError,
  type ImportCallOptions,
  type ResumeImportApi,
} from './import-client';
import type { ImportSource, ImportStageName } from './import-copy';

export type ImportStatus =
  | 'idle'
  | 'running'
  | 'review'
  | 'failed'
  | 'cancelled'
  | 'done';
export type ImportStepStatus =
  | 'pending'
  | 'running'
  | 'done'
  | 'skipped'
  | 'failed';
export type ImportPageStatus =
  | 'pending'
  | 'running'
  | 'done'
  | 'failed'
  | 'skipped';
export type ImportPageSource = 'text' | 'ocr';
export type ImportNote =
  | 'truncated'
  | 'ocr_skipped'
  | 'ocr_unavailable'
  | 'page_skipped';

export interface ImportFailure {
  stage: ImportStageName;
  reason: string;
  /** Raw server message, when any. Technical and English: shown as detail. */
  detail: string;
  retryable: boolean;
  /** The page being read when an OCR step failed. */
  page: number | null;
  /** For `ocr_busy`: how long the client should wait, from the server. */
  retryAfterMs: number | undefined;
}

export interface ResumeImportPageState {
  page: number;
  /** True for every page read by OCR, including pages the user sent to OCR. */
  needsOcr: boolean;
  status: ImportPageStatus;
  source: ImportPageSource | null;
  text: string;
  /** Mean word confidence of the OCR pass, 0..100. */
  confidence: number | null;
  lowConfidence: string[];
  durationMs: number | null;
}

export type ImportStageStates = Record<ImportStageName, ImportStepStatus>;

export interface ResumeImportSnapshot {
  fileName: string;
  fileSize: number;
  kind: ResumeImportFileKind | null;
  status: ImportStatus;
  /** The step in progress, or the one that failed. */
  stage: ImportStageName;
  stages: ImportStageStates;
  totalPages: number;
  pages: ResumeImportPageState[];
  /** Pages that need OCR but were left out by the per-request limit. */
  ocrOverLimit: number;
  /** 0..100 */
  progress: number;
  /** Upload ratio of the request in flight, 0..1. */
  uploadRatio: number;
  lang: ResumeImportLang;
  /** The language was picked from the UI locale, not chosen by the user. */
  langAutomatic: boolean;
  /** The text to review. The user may correct it (`setText`). */
  text: string;
  structure: ResumeStructure;
  source: ImportSource | null;
  /** Mean OCR confidence over the pages read by OCR, 0..100. */
  ocrConfidence: number | null;
  /** Words the OCR engine was unsure about, for the review screen. */
  lowConfidence: string[];
  notes: ImportNote[];
  /** Warnings from the server about the file itself (DOCX, text). */
  warnings: string[];
  /** Wall-clock time from the first request to the review screen. */
  durationMs: number | null;
  error: ImportFailure | null;
  /** The user changed the recognized text. */
  edited: boolean;
}

/** What the workflow receives when the user confirms the import. */
export interface ResumeImportResult {
  text: string;
  source: ImportSource;
  fileName: string;
  /** 0..1, or null when the text came from an exact text layer. */
  confidence: number | null;
  warnings: string[];
}

/** Reasons another attempt cannot fix: the user has to change the file. */
const PERMANENT_REASONS = new Set([
  'file_missing',
  'file_empty',
  'file_too_large',
  'unsupported_type',
  'not_a_pdf',
  'pdf_encrypted',
  'pdf_corrupted',
  'pdf_no_pages',
  'ocr_disabled',
  'ocr_language_unsupported',
]);

export function isRetryableReason(reason: string) {
  return !PERMANENT_REASONS.has(reason);
}

/** Rejects an unusable file before anything is uploaded. */
export function localFileProblem(
  file: File
): { stage: ImportStageName; reason: string; detail: string } | null {
  if (!file.size) return { stage: 'read', reason: 'file_empty', detail: '' };
  if (file.size > RESUME_IMPORT_MAX_BYTES) {
    return {
      stage: 'read',
      reason: 'file_too_large',
      detail: `${file.size} bytes`,
    };
  }
  if (!detectFileKind(file.name, file.type)) {
    return {
      stage: 'read',
      reason: 'unsupported_type',
      detail: `${file.name} (${file.type || 'no mime type'})`,
    };
  }
  return null;
}

function freshStages(): ImportStageStates {
  return {
    read: 'pending',
    extract: 'pending',
    ocr: 'pending',
    structure: 'pending',
  };
}

function withStage(
  stages: ImportStageStates,
  stage: ImportStageName,
  status: ImportStepStatus
): ImportStageStates {
  return { ...stages, [stage]: status };
}

/**
 * 0..100, from the steps that finished and the upload in flight. One scale for
 * every file: whether a PDF has scanned pages is only known after the
 * inspection, and a scale that changes then makes the bar jump backwards.
 */
export function computeImportProgress(
  view: Pick<ResumeImportSnapshot, 'status' | 'stage' | 'pages' | 'uploadRatio'>
) {
  if (view.status === 'review' || view.status === 'done') return 100;
  const ocrPages = view.pages.filter(
    (page) => page.needsOcr && page.status !== 'skipped'
  );
  const ocrDone = ocrPages.filter((page) => page.status === 'done').length;
  if (view.stage === 'read') return Math.round(14 * view.uploadRatio);
  if (view.stage === 'extract') return 22;
  if (view.stage === 'ocr') {
    if (!ocrPages.length) return 88;
    // Only the page being read contributes its upload ratio; a finished page
    // already counts as a whole page.
    const uploading = ocrPages.some((page) => page.status === 'running')
      ? view.uploadRatio
      : 0;
    const share = Math.min(1, (ocrDone + uploading) / ocrPages.length);
    return 22 + Math.round(66 * share);
  }
  return 95;
}

function defaultLang(locale?: 'zh' | 'en'): ResumeImportLang {
  return locale === 'en' ? 'eng' : 'chi_sim';
}

function initialSnapshot(
  file: File,
  lang: ResumeImportLang,
  langAutomatic: boolean
): ResumeImportSnapshot {
  return {
    fileName: file.name,
    fileSize: file.size,
    kind: null,
    status: 'idle',
    stage: 'read',
    stages: freshStages(),
    totalPages: 0,
    pages: [],
    ocrOverLimit: 0,
    progress: 0,
    uploadRatio: 0,
    lang,
    langAutomatic,
    text: '',
    structure: structureResumeText(''),
    source: null,
    ocrConfidence: null,
    lowConfidence: [],
    notes: [],
    warnings: [],
    durationMs: null,
    error: null,
    edited: false,
  };
}

/** Resolves after `ms`, or as soon as `signal` aborts. */
function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    function cancel() {
      clearTimeout(timer);
      resolve();
    }
    signal.addEventListener('abort', cancel, { once: true });
  });
}

export interface ImportRunnerOptions {
  file: File;
  api: ResumeImportApi;
  /** Picks the OCR language when `lang` is not given. */
  locale?: 'zh' | 'en';
  lang?: ResumeImportLang;
  /** How long the "organize" step stays visible. It is otherwise instant. */
  organizeMs?: number;
}

export interface ImportRunner {
  subscribe(listener: (snapshot: ResumeImportSnapshot) => void): () => void;
  getSnapshot(): ResumeImportSnapshot;
  /** Starts over: uploads the file and inspects it again. */
  start(): Promise<void>;
  /** Continues from the failed step, keeping every page already read. */
  retry(): Promise<void>;
  /** Reads one page with OCR again, then continues. */
  retryPage(page: number): Promise<void>;
  /** Replaces a page's text layer with what OCR reads. */
  forceOcr(page: number): Promise<void>;
  /** Leaves a page out of the result. */
  skipPage(page: number): void;
  setLang(lang: ResumeImportLang): void;
  /** Reads every OCR page again in the current language. */
  reOcr(): Promise<void>;
  /** The user corrected the recognized text. */
  setText(text: string): void;
  /** Drops the user's corrections and goes back to what the file said. */
  resetText(): void;
  cancel(): void;
  /** Accepts the text as it stands now. */
  confirm(): ResumeImportResult | null;
}

export function createImportRunner(options: ImportRunnerOptions): ImportRunner {
  const { file, api } = options;
  const organizeMs = options.organizeMs ?? 350;
  const listeners = new Set<(snapshot: ResumeImportSnapshot) => void>();
  let snapshot = initialSnapshot(
    file,
    options.lang ?? defaultLang(options.locale),
    !options.lang
  );
  let inspection: ResumeImportInspection | null = null;
  let startedAt = 0;
  let controller: AbortController | null = null;
  // Bumped on every cancel and restart: late answers from an old run are dropped.
  let epoch = 0;

  function emit(patch: Partial<ResumeImportSnapshot>) {
    const next = { ...snapshot, ...patch };
    next.progress = patch.progress ?? computeImportProgress(next);
    snapshot = next;
    listeners.forEach((listener) => listener(snapshot));
  }

  function patchPage(page: number, patch: Partial<ResumeImportPageState>) {
    emit({
      pages: snapshot.pages.map((item) =>
        item.page === page ? { ...item, ...patch } : item
      ),
    });
  }

  function beginStage(stage: ImportStageName) {
    emit({
      stage,
      stages: withStage(snapshot.stages, stage, 'running'),
      uploadRatio: 0,
    });
  }

  function endStage(stage: ImportStageName, status: 'done' | 'skipped') {
    emit({ stages: withStage(snapshot.stages, stage, status) });
  }

  /** Options for one request of this run: its abort signal and its progress. */
  function watch(current: number, signal: AbortSignal): ImportCallOptions {
    return {
      signal,
      onProgress: ({ ratio }) => {
        if (current !== epoch) return;
        // Once the bytes are on the server, the time left is the server
        // reading the file: that belongs to the next step.
        if (ratio >= 1 && snapshot.stage === 'read') {
          endStage('read', 'done');
          beginStage('extract');
        } else emit({ uploadRatio: ratio });
      },
    };
  }

  function queuedPages() {
    return snapshot.pages.filter(
      (page) => page.needsOcr && page.status === 'pending'
    );
  }

  function acceptInspection(result: ResumeImportInspection) {
    const overLimit = new Set(result.skippedOcrPages);
    emit({
      kind: result.kind,
      totalPages: result.totalPages,
      ocrOverLimit: result.skippedOcrPages.length,
      warnings: result.document?.warnings ?? [],
      pages: result.pages.map((page) => ({
        page: page.page,
        needsOcr: page.needsOcr,
        status: page.needsOcr
          ? overLimit.has(page.page)
            ? 'skipped'
            : 'pending'
          : 'done',
        source: page.needsOcr ? null : 'text',
        text: page.needsOcr ? '' : (page.text ?? ''),
        confidence: null,
        lowConfidence: [],
        durationMs: null,
      })),
    });
    endStage('extract', 'done');
  }

  async function readPage(page: number, current: number, signal: AbortSignal) {
    patchPage(page, { status: 'running' });
    try {
      const result = await api.ocr(file, page, {
        ...watch(current, signal),
        lang: snapshot.lang,
      });
      if (current !== epoch) return;
      patchPage(page, {
        status: 'done',
        source: 'ocr',
        text: result.text,
        confidence: result.confidence,
        lowConfidence: result.lowConfidence,
        durationMs: result.durationMs,
      });
    } catch (error) {
      patchPage(page, { status: 'failed' });
      throw error;
    }
  }

  /** Joins the pages in order and hands the result to the review screen. */
  function organize() {
    const text = mergeImportedPages(
      snapshot.pages.map((page) => ({ page: page.page, text: page.text }))
    );
    const fromOcr = snapshot.pages.filter((page) => page.source === 'ocr');
    const fromText = snapshot.pages.filter((page) => page.source === 'text');
    const isDocument = snapshot.kind === 'document' || snapshot.kind === 'text';
    const notes = new Set<ImportNote>();
    if (inspection?.truncated) notes.add('truncated');
    if (snapshot.ocrOverLimit) notes.add('ocr_skipped');
    if (
      inspection &&
      !inspection.ocrAvailable &&
      snapshot.pages.some((page) => page.needsOcr)
    ) {
      notes.add('ocr_unavailable');
    }
    const skipped = snapshot.pages.filter(
      (page) => page.status === 'skipped'
    ).length;
    if (skipped > snapshot.ocrOverLimit) notes.add('page_skipped');
    emit({
      text,
      structure: structureResumeText(text),
      source: isDocument
        ? 'document'
        : fromOcr.length === 0
          ? 'text'
          : fromText.length === 0
            ? 'ocr'
            : 'mixed',
      ocrConfidence: fromOcr.length
        ? Math.round(
            fromOcr.reduce((sum, page) => sum + (page.confidence ?? 0), 0) /
              fromOcr.length
          )
        : null,
      lowConfidence: [
        ...new Set(fromOcr.flatMap((page) => page.lowConfidence)),
      ],
      notes: [...notes],
      stages: {
        read: 'done',
        extract: 'done',
        ocr: snapshot.stages.ocr === 'skipped' ? 'skipped' : 'done',
        structure: 'done',
      },
      progress: 100,
      uploadRatio: 1,
      status: 'review',
      stage: 'structure',
      durationMs: startedAt ? Date.now() - startedAt : null,
      error: null,
      edited: false,
    });
  }

  function fail(error: unknown) {
    const stage = snapshot.stage;
    const reason =
      error instanceof ImportRequestError ? error.reason : 'read_failed';
    if (reason === 'cancelled') {
      emit({
        status: 'cancelled',
        stages: withStage(snapshot.stages, stage, 'pending'),
      });
      return;
    }
    emit({
      status: 'failed',
      stages: withStage(snapshot.stages, stage, 'failed'),
      error: {
        stage,
        reason,
        detail: error instanceof Error ? error.message : '',
        retryable: isRetryableReason(reason),
        page:
          stage === 'ocr'
            ? (snapshot.pages.find((item) => item.status === 'failed')?.page ??
              null)
            : null,
        retryAfterMs:
          error instanceof ImportRequestError ? error.retryAfterMs : undefined,
      },
    });
  }

  async function run() {
    const current = ++epoch;
    controller?.abort();
    const local = new AbortController();
    controller = local;
    if (!startedAt) startedAt = Date.now();
    emit({ status: 'running', error: null });
    try {
      if (!inspection) {
        beginStage('read');
        const result = await api.inspect(file, watch(current, local.signal));
        if (current !== epoch) return;
        inspection = result;
        endStage('read', 'done');
        // A upload that reported no progress never moved the step along.
        if (snapshot.stage === 'read') beginStage('extract');
        acceptInspection(result);
      }

      const unread = queuedPages();
      if (unread.length && !inspection?.ocrAvailable) {
        // Pages without a text layer are lost; the rest can still be used.
        for (const page of unread) patchPage(page.page, { status: 'skipped' });
      }
      if (queuedPages().length) {
        beginStage('ocr');
        for (;;) {
          const next = queuedPages()[0];
          if (!next) break;
          await readPage(next.page, current, local.signal);
          if (current !== epoch) return;
        }
        endStage('ocr', 'done');
      } else if (snapshot.stages.ocr === 'pending') {
        endStage('ocr', 'skipped');
      }

      beginStage('structure');
      await pause(organizeMs, local.signal);
      if (current !== epoch) return;
      organize();
    } catch (error) {
      if (current !== epoch) return;
      fail(error);
    }
  }

  function start() {
    inspection = null;
    startedAt = 0;
    const problem = localFileProblem(file);
    if (problem) {
      snapshot = initialSnapshot(file, snapshot.lang, snapshot.langAutomatic);
      emit({
        status: 'failed',
        stages: withStage(snapshot.stages, problem.stage, 'failed'),
        error: { ...problem, retryable: false, page: null, retryAfterMs: undefined },
      });
      return Promise.resolve();
    }
    snapshot = initialSnapshot(file, snapshot.lang, snapshot.langAutomatic);
    return run();
  }

  /** Puts pages back in the queue, then continues the flow. */
  function enqueue(pages: number[]) {
    for (const page of pages) {
      patchPage(page, { needsOcr: true, status: 'pending' });
    }
    return run();
  }

  function retry() {
    if (!inspection) return start();
    return enqueue(
      snapshot.pages
        .filter((page) => page.status === 'failed')
        .map((page) => page.page)
    );
  }

  function cancel() {
    epoch += 1;
    controller?.abort();
    controller = null;
    // A page that was being read goes back in the queue for the next attempt.
    emit({
      status: 'cancelled',
      pages: snapshot.pages.map((page) =>
        page.status === 'running' ? { ...page, status: 'pending' } : page
      ),
      stages: withStage(snapshot.stages, snapshot.stage, 'pending'),
    });
  }

  function confirm(): ResumeImportResult | null {
    if (snapshot.status !== 'review') return null;
    const isDocument = snapshot.kind === 'document' || snapshot.kind === 'text';
    emit({ status: 'done' });
    return {
      text: snapshot.text,
      source: snapshot.source ?? 'text',
      fileName: file.name,
      confidence: isDocument
        ? (inspection?.document?.confidence ?? null)
        : snapshot.ocrConfidence === null
          ? null
          : snapshot.ocrConfidence / 100,
      warnings: isDocument ? snapshot.warnings : [],
    };
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      listener(snapshot);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot() {
      return snapshot;
    },
    start,
    retry,
    retryPage: (page) => enqueue([page]),
    forceOcr: (page) => enqueue([page]),
    skipPage(page) {
      patchPage(page, { status: 'skipped', text: '' });
      if (!snapshot.pages.some((item) => item.status === 'failed')) organize();
    },
    setLang(next) {
      emit({ lang: next, langAutomatic: false });
    },
    reOcr() {
      return enqueue(
        snapshot.pages
          .filter((page) => page.needsOcr && page.status !== 'skipped')
          .map((page) => page.page)
      );
    },
    setText(text) {
      emit({
        text,
        structure: structureResumeText(text),
        edited: snapshot.edited || text !== snapshot.text,
      });
    },
    resetText: organize,
    cancel,
    confirm,
  };
}
