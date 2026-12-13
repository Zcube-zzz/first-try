import { classifyPdfError, ResumeImportError } from './errors';
import {
  countReadableChars,
  normalizeImportedText,
  pageNeedsOcr,
} from './text';
import { RESUME_IMPORT_MAX_PDF_PAGES, RESUME_IMPORT_OCR_WIDTH } from './types';

interface PdfParser {
  getText(params?: { first?: number }): Promise<{
    total: number;
    pages: Array<{ num?: number; text?: string }>;
  }>;
  getScreenshot(params: {
    partial: number[];
    desiredWidth: number;
    imageDataUrl: boolean;
    imageBuffer: boolean;
  }): Promise<{ pages: Array<{ data: Uint8Array }> }>;
  destroy(): Promise<void>;
}

/** A PDF header may follow a leading byte-order mark or junk bytes. */
export function isPdf(data: Uint8Array) {
  const head = Buffer.from(
    data.buffer,
    data.byteOffset,
    Math.min(data.byteLength, 1024)
  );
  return head.includes('%PDF-');
}

function ensureCanvasGlobals() {
  const g = globalThis as Record<string, unknown>;
  if (typeof g.DOMMatrix !== 'undefined') return;
  try {
    // pdf.js (inside pdf-parse) expects DOMMatrix/Path2D/ImageData globals;
    // Node on Netlify does not provide them, @napi-rs/canvas does.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const canvas = require('@napi-rs/canvas') as Record<string, unknown>;
    for (const key of ['DOMMatrix', 'Path2D', 'ImageData']) {
      if (typeof g[key] === 'undefined' && canvas[key]) g[key] = canvas[key];
    }
  } catch {
    // Fall through: pdf-parse will surface its own load error.
  }
}

function createParser(data: Uint8Array) {
  ensureCanvasGlobals();
  // A literal require keeps the external CJS entry traceable, matching the
  // tracing rules in next.config.mjs for this route.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { PDFParse } = require('pdf-parse') as {
    PDFParse: new (options: { data: Uint8Array }) => PdfParser;
  };
  // pdf-parse transfers the buffer to its worker thread; hand over a copy so
  // the caller's bytes stay usable for the next page.
  return new PDFParse({ data: new Uint8Array(data) });
}

export interface PdfInspection {
  totalPages: number;
  pageTexts: string[];
  truncated: boolean;
}

/** Reads the text layer of every page (capped) without rendering anything. */
export async function inspectPdf(data: Uint8Array): Promise<PdfInspection> {
  const parser = createParser(data);
  try {
    const result = await parser.getText({
      first: RESUME_IMPORT_MAX_PDF_PAGES,
    });
    const pageTexts = result.pages.map((page) =>
      normalizeImportedText(page.text ?? '')
    );
    const totalPages = Math.max(result.total, pageTexts.length);
    if (!totalPages) throw new ResumeImportError('pdf_no_pages');
    return {
      totalPages,
      pageTexts,
      truncated: totalPages > pageTexts.length,
    };
  } catch (error) {
    throw classifyPdfError(error);
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}

export function pdfPagePlan(pageTexts: string[]) {
  return pageTexts.map((text, index) => ({
    page: index + 1,
    chars: countReadableChars(text),
    needsOcr: pageNeedsOcr(text),
  }));
}

/** Renders one page to PNG for OCR. Rendering is the expensive pdf.js step. */
export async function renderPdfPage(
  data: Uint8Array,
  pageNumber: number
): Promise<Buffer> {
  const parser = createParser(data);
  try {
    const shot = await parser.getScreenshot({
      partial: [pageNumber],
      desiredWidth: RESUME_IMPORT_OCR_WIDTH,
      imageDataUrl: false,
      imageBuffer: true,
    });
    const page = shot.pages[0];
    if (!page) throw new ResumeImportError('page_out_of_range');
    return Buffer.from(
      page.data.buffer,
      page.data.byteOffset,
      page.data.byteLength
    );
  } catch (error) {
    throw classifyPdfError(error);
  } finally {
    await parser.destroy().catch(() => undefined);
  }
}
