/**
 * Browser side of the staged import: uploads the file to `/api/resume/parse`
 * with real progress, and turns every failure into a `reason` the UI can
 * explain. No Node imports: this file ships to the browser.
 */

import type {
  ResumeImportInspection,
  ResumeImportLang,
  ResumeImportOcrPage,
} from '@/shared/services/resume-import/types';

export interface ImportUploadProgress {
  loaded: number;
  total: number;
  /** 0..1 */
  ratio: number;
}

export interface ImportCallOptions {
  signal?: AbortSignal;
  onProgress?: (progress: ImportUploadProgress) => void;
}

export interface ResumeImportApi {
  inspect(
    file: File,
    options?: ImportCallOptions
  ): Promise<ResumeImportInspection>;
  ocr(
    file: File,
    page: number,
    options?: ImportCallOptions & { lang?: ResumeImportLang }
  ): Promise<ResumeImportOcrPage>;
}

export interface ImportTimeouts {
  inspect: number;
  ocr: number;
}

/** The server answers within these; the browser waits a little longer. */
export const IMPORT_TIMEOUTS: ImportTimeouts = { inspect: 60_000, ocr: 130_000 };

/** A failed step. `reason` is a `ResumeImportReason` or a transport reason. */
export class ImportRequestError extends Error {
  readonly reason: string;
  readonly status: number;
  readonly retryAfterMs: number | undefined;

  constructor(
    reason: string,
    message: string,
    status = 0,
    retryAfterMs?: number
  ) {
    super(message);
    this.name = 'ImportRequestError';
    this.reason = reason;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }
}

interface Envelope {
  code?: number;
  message?: string;
  data?: unknown;
}

function reasonFromStatus(status: number) {
  if (status === 413) return 'file_too_large';
  if (status === 429) return 'ocr_busy';
  if (status === 504 || status === 524) return 'timeout';
  return 'http';
}

function retryAfterMs(payload: Envelope | null, xhr: XMLHttpRequest) {
  const data = payload?.data as { retryAfterMs?: unknown } | undefined;
  if (data && typeof data.retryAfterMs === 'number') return data.retryAfterMs;
  const header = Number(xhr.getResponseHeader('retry-after'));
  return Number.isFinite(header) && header > 0 ? header * 1000 : undefined;
}

function requestError(
  xhr: XMLHttpRequest,
  payload: Envelope | null
): ImportRequestError {
  const data = payload?.data as { reason?: unknown } | undefined;
  const reason =
    typeof data?.reason === 'string' && data.reason
      ? data.reason
      : reasonFromStatus(xhr.status);
  return new ImportRequestError(
    reason,
    typeof payload?.message === 'string' ? payload.message : '',
    xhr.status,
    retryAfterMs(payload, xhr)
  );
}

/**
 * `fetch` cannot report upload progress, so this uses XHR. Each request sends
 * the whole file again: the server keeps nothing between requests.
 */
export function uploadJson<T>(
  url: string,
  form: FormData,
  options: ImportCallOptions & { timeoutMs: number }
): Promise<T> {
  const { signal, onProgress, timeoutMs } = options;
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let settled = false;

    const cleanup = () => {
      window.clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    };
    const fail = (error: ImportRequestError) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };
    const onAbort = () => {
      xhr.abort();
      fail(new ImportRequestError('cancelled', 'Import cancelled'));
    };
    const timer = window.setTimeout(() => {
      xhr.abort();
      fail(new ImportRequestError('timeout', `No answer after ${timeoutMs} ms`));
    }, timeoutMs);

    xhr.open('POST', url);
    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable || event.total <= 0) return;
      onProgress?.({
        loaded: event.loaded,
        total: event.total,
        ratio: Math.min(1, event.loaded / event.total),
      });
    };
    xhr.onload = () => {
      let payload: Envelope | null = null;
      try {
        payload = xhr.responseText ? (JSON.parse(xhr.responseText) as Envelope) : null;
      } catch {
        // Not JSON: a platform error page or a proxy answer.
        payload = null;
      }
      if (xhr.status >= 200 && xhr.status < 300 && payload?.code === 0) {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(payload.data as T);
        return;
      }
      fail(requestError(xhr, payload));
    };
    // A server that answers 500 still fires `load`; this is a network drop.
    xhr.onerror = () => fail(new ImportRequestError('network', 'Network error'));
    signal?.addEventListener('abort', onAbort);
    xhr.send(form);
  });
}

export function createResumeImportApi(
  url = '/api/resume/parse',
  timeouts: ImportTimeouts = IMPORT_TIMEOUTS
): ResumeImportApi {
  return {
    inspect(file, options = {}) {
      const form = new FormData();
      form.append('file', file);
      form.append('stage', 'inspect');
      return uploadJson<ResumeImportInspection>(url, form, {
        ...options,
        timeoutMs: timeouts.inspect,
      });
    },
    ocr(file, page, options = {}) {
      const form = new FormData();
      form.append('file', file);
      form.append('stage', 'ocr');
      form.append('page', String(page));
      form.append('lang', options.lang ?? '');
      return uploadJson<ResumeImportOcrPage>(url, form, {
        signal: options.signal,
        onProgress: options.onProgress,
        timeoutMs: timeouts.ocr,
      });
    },
  };
}
