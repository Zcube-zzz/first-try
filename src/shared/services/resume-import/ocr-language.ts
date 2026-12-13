import {
  mkdir,
  readFile,
  rename,
  stat,
  unlink,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { ResumeImportError } from './errors';
import { RESUME_IMPORT_LANGS, type ResumeImportLang } from './types';

/**
 * tesseract.js downloads language models itself, with no timeout and from a
 * single CDN. A blocked CDN therefore hangs OCR forever. This loader owns that
 * download instead: cache directory first, then mirrors, each with a deadline.
 */
export const OCR_LANGUAGE_MIRRORS = [
  // Same models tesseract.js uses by default (integer "best", fast in WASM).
  'https://cdn.jsdelivr.net/npm/@tesseract.js-data/{lang}/4.0.0_best_int',
  'https://unpkg.com/@tesseract.js-data/{lang}/4.0.0_best_int',
  'https://tessdata.projectnaptha.com/4.0.0_best_int',
];

/** chi_sim (1.7 MB) and eng (2.9 MB) are both far above this. */
const MIN_LANGUAGE_BYTES = 200 * 1024;
const DOWNLOAD_TIMEOUT_MS = 20_000;

export interface OcrLanguageOptions {
  cacheDir?: string;
  /** A directory holding `<lang>.traineddata.gz`; skips every download. */
  langPath?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  mirrors?: string[];
}

export interface OcrLanguageLocation {
  /** Directory to pass to tesseract.js as `langPath`. */
  dir: string;
  file: string;
}

const inFlight = new Map<string, Promise<OcrLanguageLocation>>();

export function isOcrLang(value: unknown): value is ResumeImportLang {
  return (
    typeof value === 'string' &&
    (RESUME_IMPORT_LANGS as string[]).includes(value)
  );
}

export function getOcrCacheDir() {
  return (
    process.env.RESUMEFIT_OCR_CACHE_PATH ||
    path.join(os.tmpdir(), 'resumefit-tesseract-cache')
  );
}

/** Operators can point at vendored models to take the network out of the loop. */
export function getOcrLangPathOverride() {
  const configured = process.env.RESUMEFIT_OCR_LANG_PATH;
  return configured && configured.trim() ? path.resolve(configured.trim()) : '';
}

export function isGzip(buffer: Uint8Array) {
  return buffer.length > 2 && buffer[0] === 0x1f && buffer[1] === 0x8b;
}

async function readIfUsable(file: string) {
  try {
    const info = await stat(file);
    if (!info.isFile() || info.size < MIN_LANGUAGE_BYTES) return null;
    const handle = await readFile(file);
    // A partial download or an HTML error page must never reach the engine.
    return isGzip(handle) ? handle : null;
  } catch {
    return null;
  }
}

async function download(
  url: string,
  timeoutMs: number,
  fetchImpl: typeof fetch
): Promise<Buffer> {
  // An explicit timer, not AbortSignal.timeout(): that one is unref'd in Node,
  // so a script with nothing else pending can exit while still "downloading".
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} from ${new URL(url).host}`);
    }
    const data = Buffer.from(await response.arrayBuffer());
    if (data.length < MIN_LANGUAGE_BYTES || !isGzip(data)) {
      throw new Error(`Unexpected payload from ${new URL(url).host}`);
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function load(
  lang: ResumeImportLang,
  options: Required<OcrLanguageOptions>
): Promise<OcrLanguageLocation> {
  if (options.langPath) {
    const file = path.join(options.langPath, `${lang}.traineddata.gz`);
    if (await readIfUsable(file)) return { dir: options.langPath, file };
    throw new ResumeImportError(
      'ocr_language_unavailable',
      `RESUMEFIT_OCR_LANG_PATH has no usable ${lang}.traineddata.gz`
    );
  }

  const file = path.join(options.cacheDir, `${lang}.traineddata.gz`);
  if (await readIfUsable(file)) return { dir: options.cacheDir, file };

  let lastError = 'no mirror reached';
  for (const mirror of options.mirrors) {
    const url = `${mirror.replace(/\{lang\}/g, lang).replace(/\/$/, '')}/${lang}.traineddata.gz`;
    const temporary = `${file}.${process.pid}.${Date.now()}.part`;
    try {
      const data = await download(url, options.timeoutMs, options.fetchImpl);
      await mkdir(options.cacheDir, { recursive: true });
      await writeFile(temporary, data);
      // Rename is atomic: a concurrent request never sees a half-written model.
      await rename(temporary, file);
      return { dir: options.cacheDir, file };
    } catch (error) {
      await unlink(temporary).catch(() => undefined);
      lastError = error instanceof Error ? error.message : String(error);
    }
  }

  throw new ResumeImportError('ocr_language_unavailable', lastError);
}

/**
 * Makes sure `<lang>.traineddata.gz` is on disk and returns where to find it.
 * Concurrent callers asking for the same language share one download.
 */
export function ensureOcrLanguage(
  lang: ResumeImportLang,
  options: OcrLanguageOptions = {}
): Promise<OcrLanguageLocation> {
  if (!isOcrLang(lang)) {
    return Promise.reject(
      new ResumeImportError('ocr_language_unsupported', String(lang))
    );
  }
  const resolved: Required<OcrLanguageOptions> = {
    cacheDir: options.cacheDir ?? getOcrCacheDir(),
    langPath:
      options.langPath === undefined
        ? getOcrLangPathOverride()
        : options.langPath.trim(),
    timeoutMs: options.timeoutMs ?? DOWNLOAD_TIMEOUT_MS,
    fetchImpl: options.fetchImpl ?? fetch,
    mirrors: options.mirrors ?? OCR_LANGUAGE_MIRRORS,
  };
  const key = `${lang}\n${resolved.langPath}\n${resolved.cacheDir}`;
  const existing = inFlight.get(key);
  if (existing) return existing;
  const task = load(lang, resolved).finally(() => inFlight.delete(key));
  inFlight.set(key, task);
  return task;
}
