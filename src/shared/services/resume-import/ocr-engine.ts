import { existsSync } from 'node:fs';
import path from 'node:path';

import { errorDetail, ResumeImportError } from './errors';
import type { ResumeImportLang } from './types';

/**
 * Local OCR engine (tesseract.js, no third-party API). One warm worker at a
 * time, jobs run one after another so a burst of pages cannot exhaust memory.
 */

// 420x64 bilevel PNG reading "0123456789 OCR". Recognizing it after start tells
// a broken engine apart from a genuinely blank page; both return no text.
const SELF_TEST_PNG = Buffer.from(
  [
    'iVBORw0KGgoAAAANSUhEUgAAAaQAAABAAQAAAAB9lT64AAACG0lEQVR42u2WMW7bMBSGP8qCzSFIOGYoQB6hY6da6EVq9AQ5',
    'gGszSdG5R8hBOshBD9AblOnUrQyQgQ0ovg5WAjegC7Rr/BYJEn+9///f/wAp4d/rtuF/6oA6oA6oZ466YHDScu65GZRD3Shz',
    '60SDNLDx57oCk8I62UTBSp+xmcBJP0tKJLIunHglTys2FPrED1ZEeuAOoM9JPJG+AFJjmCECPQnY3uNLBAIhA/gKKr0KV3DW',
    'vAaPDWFtCxPPWU+fYrJmEmq64tJib5OVWSHPZSOS7WzTp7lMyizMv13GeUUX/Gw5fvzKNQBOtdsWnUNXnW/U+Ly4DEB2BIBW',
    '1TRtURE+AU507tjQamDJ1rscYHTpaS/PAuDCAHTDPYnhze6Zbm+iEiySh7AU6LpW7kDj1cMs/qx2vMaOq3fjkYjTztjxzeBk',
    'b6/giTBNqODxYVeL2p95xTJ9R01TY4A+m/Zva9E8jmmSv4yUb7hcHWlIe3wfPQQ+gP/l3MimfTvZeiAwWdVQBkB2A3AtGnAK',
    'Wlc1ngYKUMyYyu2AgQxZwIOt6zKQ3chUP2zGjou+Mi/9GUjdr4/tenF6T4m03AX7teP9vTZXBlPblMQ828ApMwkJ21NmgoqI',
    '9NjISX1TWoAwkgOn0HhQ4HAa0KGiq3kwyQAsTFOgm9KAoZtiaGs5VOerAZgRYKr8cITh5Skv4Fh5vNTiqw5/XwfUAfWMUb8B',
    'r8wHl0cgVsYAAAAASUVORK5CYII=',
  ].join(''),
  'base64'
);

const DEFAULT_TIMEOUT_MS = 120_000;
const SELF_TEST_TIMEOUT_MS = 30_000;
const LOW_CONFIDENCE = 60;
const IDLE_MS = 60_000;
const MAX_PENDING = 6;

interface OcrWord {
  text?: string;
  confidence?: number;
}

interface OcrPageData {
  text?: string;
  confidence?: number;
  blocks?: Array<{
    paragraphs?: Array<{ lines?: Array<{ words?: OcrWord[] }> }>;
  }>;
}

interface OcrWorker {
  recognize(
    image: Buffer,
    options?: Record<string, unknown>,
    output?: Record<string, boolean>
  ): Promise<{ data: OcrPageData }>;
  setParameters(params: Record<string, string>): Promise<unknown>;
  terminate(): Promise<unknown>;
}

interface EngineSession {
  lang: ResumeImportLang;
  worker: OcrWorker;
  idle: ReturnType<typeof setTimeout> | null;
}

export interface OcrEngineOptions {
  lang: ResumeImportLang;
  /** Directory containing `<lang>.traineddata.gz` (see `ensureOcrLanguage`). */
  langDir: string;
  cacheDir: string;
  timeoutMs?: number;
}

export interface OcrRecognition {
  text: string;
  confidence: number;
  lowConfidence: string[];
}

let session: EngineSession | null = null;
let chain: Promise<unknown> = Promise.resolve();
let pending = 0;

export function isOcrEnabled() {
  return process.env.RESUMEFIT_LOCAL_OCR !== 'false';
}

function withDeadline<T>(work: Promise<T>, timeoutMs: number, stage: string) {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new ResumeImportError('ocr_timeout', stage)),
      timeoutMs
    );
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      }
    );
  });
}

async function releaseWorker() {
  const current = session;
  session = null;
  if (!current) return;
  if (current.idle) clearTimeout(current.idle);
  await current.worker.terminate().catch(() => undefined);
}

function scheduleIdleRelease() {
  if (!session) return;
  if (session.idle) clearTimeout(session.idle);
  session.idle = setTimeout(() => {
    void releaseWorker();
  }, IDLE_MS);
  session.idle.unref?.();
}

function languageFailure(error: unknown) {
  const detail = errorDetail(error);
  return /initialization failed|traineddata|language|network error|fetch/i.test(
    detail
  )
    ? new ResumeImportError('ocr_language_unavailable', detail)
    : new ResumeImportError('ocr_engine_failed', detail);
}

/** A model that the WASM core cannot run aborts with empty output, not an error. */
async function verifyEngine(worker: OcrWorker) {
  let data: OcrPageData;
  try {
    const result = await withDeadline(
      worker.recognize(SELF_TEST_PNG, {}, { text: true }),
      SELF_TEST_TIMEOUT_MS,
      'self-test'
    );
    data = result.data;
  } catch (error) {
    throw error instanceof ResumeImportError ? error : languageFailure(error);
  }
  const digits = (data.text ?? '').replace(/\D/g, '');
  if (
    !digits.includes('0123456789') &&
    !/01234567|12345678|23456789/.test(digits)
  ) {
    throw new ResumeImportError(
      'ocr_engine_failed',
      `self-test read "${(data.text ?? '').trim().slice(0, 40)}"`
    );
  }
}

/**
 * Where the worker script is, when this bundle can say. The literal
 * `require.resolve` is what tells Next's file tracer to ship the script, but
 * only webpack answers it with a path: Turbopack returns one of its own module
 * ids, which tesseract.js then rejects as a worker filename. So the answer is
 * checked before use. Without it tesseract.js, which runs outside the bundle,
 * falls back to its own default: the script next to itself.
 */
function workerScriptPath(): string | undefined {
  try {
    const resolved = require.resolve(
      'tesseract.js/src/worker-script/node/index.js'
    ) as string;
    return path.isAbsolute(resolved) && existsSync(resolved)
      ? resolved
      : undefined;
  } catch {
    return undefined;
  }
}

async function acquireWorker(options: OcrEngineOptions) {
  if (session && session.lang === options.lang) return session.worker;
  await releaseWorker();

  // A literal require keeps the CJS entry traceable.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const tesseract = require('tesseract.js') as {
    createWorker(
      langs: string,
      oem: number,
      options?: Record<string, unknown>
    ): Promise<OcrWorker>;
    OEM: { LSTM_ONLY: number };
    PSM: { AUTO: string };
  };
  let worker: OcrWorker;
  const workerPath = workerScriptPath();
  try {
    worker = await tesseract.createWorker(
      options.lang,
      tesseract.OEM.LSTM_ONLY,
      {
        langPath: options.langDir,
        cachePath: options.cacheDir,
        // Without these tesseract.js writes models into the working directory
        // and downloads them with no timeout.
        cacheMethod: 'none',
        ...(workerPath ? { workerPath } : {}),
        errorHandler: () => undefined,
        logger: () => undefined,
      }
    );
  } catch (error) {
    throw languageFailure(error);
  }

  try {
    await worker.setParameters({
      preserve_interword_spaces: '1',
      user_defined_dpi: '300',
      tessedit_pageseg_mode: tesseract.PSM.AUTO,
    });
    await verifyEngine(worker);
  } catch (error) {
    await worker.terminate().catch(() => undefined);
    throw error;
  }

  session = { lang: options.lang, worker, idle: null };
  return worker;
}

function lowConfidenceWords(data: OcrPageData) {
  const words: string[] = [];
  const seen = new Set<string>();
  for (const block of data.blocks ?? []) {
    for (const paragraph of block.paragraphs ?? []) {
      for (const line of paragraph.lines ?? []) {
        for (const word of line.words ?? []) {
          const text = (word.text ?? '').trim();
          if (!text || (word.confidence ?? 100) >= LOW_CONFIDENCE) continue;
          if (seen.has(text)) continue;
          seen.add(text);
          words.push(text);
          if (words.length >= 200) return words;
        }
      }
    }
  }
  return words;
}

async function run(
  image: Buffer,
  options: OcrEngineOptions
): Promise<OcrRecognition> {
  const worker = await acquireWorker(options);
  scheduleIdleRelease();
  let data: OcrPageData;
  try {
    const result = await withDeadline(
      worker.recognize(image, {}, { text: true, blocks: true }),
      options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      'recognize'
    );
    data = result.data;
  } catch (error) {
    // A worker that failed or timed out may still be busy; replace it.
    await releaseWorker();
    throw error instanceof ResumeImportError ? error : languageFailure(error);
  }
  scheduleIdleRelease();
  return {
    text: data.text ?? '',
    confidence: Math.round(data.confidence ?? 0),
    lowConfidence: lowConfidenceWords(data),
  };
}

/** Queues one image. Requests beyond `MAX_PENDING` fail fast with `ocr_busy`. */
export function recognizeWithOcr(
  image: Buffer,
  options: OcrEngineOptions
): Promise<OcrRecognition> {
  if (!isOcrEnabled()) {
    return Promise.reject(new ResumeImportError('ocr_disabled'));
  }
  if (pending >= MAX_PENDING) {
    return Promise.reject(new ResumeImportError('ocr_busy'));
  }
  pending += 1;
  const job = chain.then(
    () => run(image, options),
    () => run(image, options)
  );
  chain = job.catch(() => undefined);
  return job.finally(() => {
    pending -= 1;
  });
}

export async function releaseOcrWorker() {
  await releaseWorker();
}

/** For tests and diagnostics: the engine is warm for this language, if any. */
export function activeOcrLanguage(): ResumeImportLang | null {
  return session?.lang ?? null;
}
