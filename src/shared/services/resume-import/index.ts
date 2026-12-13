import { extractResumeTextFromFile } from '@/shared/services/resume/extract';

import { legacyParseReason, ResumeImportError } from './errors';
import { detectFileKind } from './file-kind';
import { prepareImageForOcr } from './image';
import { isOcrEnabled, recognizeWithOcr } from './ocr-engine';
import { ensureOcrLanguage, isOcrLang } from './ocr-language';
import { inspectPdf, isPdf, pdfPagePlan, renderPdfPage } from './pdf';
import { countReadableChars, normalizeOcrText } from './text';
import {
  RESUME_IMPORT_LANGS,
  RESUME_IMPORT_MAX_BYTES,
  RESUME_IMPORT_MAX_OCR_PAGES,
  RESUME_IMPORT_MAX_PDF_PAGES,
  type ResumeImportInspection,
  type ResumeImportLang,
  type ResumeImportOcrPage,
} from './types';

export {
  RESUME_IMPORT_HTTP_STATUS,
  ResumeImportError,
  legacyParseReason,
} from './errors';
export {
  activeOcrLanguage,
  isOcrEnabled,
  releaseOcrWorker,
} from './ocr-engine';
export { ensureOcrLanguage, isOcrLang } from './ocr-language';
export { planContrastStretch } from './image';
export { isPdf } from './pdf';
export * from './file-kind';
export * from './text';
export * from './types';

function assertUsableFile(file: File) {
  if (!file.size) throw new ResumeImportError('file_empty');
  if (file.size > RESUME_IMPORT_MAX_BYTES) {
    throw new ResumeImportError(
      'file_too_large',
      `${file.size} bytes, limit ${RESUME_IMPORT_MAX_BYTES}`
    );
  }
  const kind = detectFileKind(file.name, file.type);
  if (!kind) {
    throw new ResumeImportError(
      'unsupported_type',
      `${file.name} (${file.type || 'no mime type'})`
    );
  }
  return kind;
}

function defaultLang(locale?: string): ResumeImportLang {
  return locale === 'en' ? 'eng' : 'chi_sim';
}

/**
 * Stage 1 of the import. For a PDF it reads every text layer and says which
 * pages need OCR; images always do; DOCX and text files are read right here.
 */
export async function inspectResumeFile(
  file: File,
  options: { maxOcrPages?: number } = {}
): Promise<ResumeImportInspection> {
  const kind = assertUsableFile(file);
  const maxOcrPages = Math.max(
    1,
    Math.min(
      options.maxOcrPages ?? RESUME_IMPORT_MAX_OCR_PAGES,
      RESUME_IMPORT_MAX_OCR_PAGES
    )
  );
  const base = {
    fileName: file.name,
    sizeBytes: file.size,
    skippedOcrPages: [] as number[],
    truncated: false,
    maxOcrPages,
    maxPdfPages: RESUME_IMPORT_MAX_PDF_PAGES,
    ocrAvailable: isOcrEnabled(),
    languages: RESUME_IMPORT_LANGS,
  };

  if (kind === 'document' || kind === 'text') {
    let result;
    try {
      result = await extractResumeTextFromFile(file);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new ResumeImportError(
        legacyParseReason(message) ?? 'unsupported_type',
        message
      );
    }
    return {
      ...base,
      kind,
      totalPages: 1,
      pages: [
        {
          page: 1,
          chars: countReadableChars(result.text),
          needsOcr: false,
          text: result.text,
        },
      ],
      text: result.text,
      ocrPages: [],
      document: { confidence: result.confidence, warnings: result.warnings },
    };
  }

  const data = new Uint8Array(await file.arrayBuffer());
  if (kind === 'image') {
    return {
      ...base,
      kind,
      totalPages: 1,
      pages: [{ page: 1, chars: 0, needsOcr: true }],
      text: '',
      ocrPages: [1],
    };
  }

  if (!isPdf(data)) throw new ResumeImportError('not_a_pdf', file.name);
  const pdf = await inspectPdf(data);
  const plan = pdfPagePlan(pdf.pageTexts);
  const ocrCandidates = plan
    .filter((page) => page.needsOcr)
    .map((page) => page.page);
  return {
    ...base,
    kind,
    totalPages: pdf.totalPages,
      pages: plan.map((page) => ({
        ...page,
        text: page.needsOcr ? '' : pdf.pageTexts[page.page - 1],
      })),
      text: pdf.pageTexts
      .filter((_, index) => !plan[index].needsOcr)
      .filter(Boolean)
      .join('\n'),
    ocrPages: ocrCandidates.slice(0, maxOcrPages),
    skippedOcrPages: ocrCandidates.slice(maxOcrPages),
    truncated: pdf.truncated,
  };
}

/**
 * Stage 2, one page per request so the browser can show real progress and
 * retry a single failed page instead of the whole document.
 */
export async function ocrResumeFilePage(
  file: File,
  pageNumber: number,
  options: { lang?: string; locale?: string } = {}
): Promise<ResumeImportOcrPage> {
  const kind = assertUsableFile(file);
  if (kind !== 'pdf' && kind !== 'image') {
    throw new ResumeImportError(
      'unsupported_type',
      'only PDF pages and images'
    );
  }
  if (!Number.isInteger(pageNumber) || pageNumber < 1) {
    throw new ResumeImportError('page_out_of_range', String(pageNumber));
  }
  const requested = options.lang ?? defaultLang(options.locale);
  const lang = isOcrLang(requested) ? requested : defaultLang(options.locale);
  const data = new Uint8Array(await file.arrayBuffer());
  if (kind === 'pdf' && !isPdf(data)) {
    throw new ResumeImportError('not_a_pdf', file.name);
  }

  const location = await ensureOcrLanguage(lang);
  const started = performance.now();
  const image = await prepareImageForOcr(
    kind === 'pdf' ? await renderPdfPage(data, pageNumber) : Buffer.from(data)
  );
  const recognition = await recognizeWithOcr(image, {
    lang,
    langDir: location.dir,
    cacheDir: location.dir,
  });
  const text = normalizeOcrText(recognition.text);
  if (!countReadableChars(text)) throw new ResumeImportError('ocr_empty_page');

  return {
    page: kind === 'image' ? 1 : pageNumber,
    text,
    confidence: recognition.confidence,
    lowConfidence: recognition.lowConfidence,
    lang,
    durationMs: Math.round(performance.now() - started),
  };
}
