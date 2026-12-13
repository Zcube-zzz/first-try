import type { ResumeImportReason } from './types';

/** An import failure with a stable reason the browser can translate. */
export class ResumeImportError extends Error {
  readonly reason: ResumeImportReason;
  readonly detail: string;

  constructor(reason: ResumeImportReason, detail = '') {
    super(detail ? `${reason}: ${detail}` : reason);
    this.name = 'ResumeImportError';
    this.reason = reason;
    this.detail = detail;
  }
}

export const RESUME_IMPORT_HTTP_STATUS: Record<ResumeImportReason, number> = {
  file_missing: 400,
  read_failed: 500,
  file_empty: 400,
  file_too_large: 400,
  unsupported_type: 400,
  not_a_pdf: 400,
  pdf_encrypted: 400,
  pdf_corrupted: 400,
  pdf_no_pages: 400,
  page_out_of_range: 400,
  ocr_disabled: 503,
  ocr_language_unsupported: 400,
  ocr_language_unavailable: 503,
  ocr_engine_failed: 503,
  ocr_empty_page: 422,
  ocr_busy: 429,
  ocr_timeout: 504,
};

export function errorDetail(error: unknown) {
  if (error instanceof Error) {
    return `${error.name !== 'Error' ? `${error.name}: ` : ''}${error.message}`;
  }
  return typeof error === 'string' ? error : 'Unknown error';
}

/** Maps pdf.js / pdf-parse failures onto reasons a user can act on. */
export function classifyPdfError(error: unknown): ResumeImportError {
  if (error instanceof ResumeImportError) return error;
  const detail = errorDetail(error);
  const name = error instanceof Error ? error.name : '';
  if (
    name === 'PasswordException' ||
    /password|encrypt/i.test(detail) ||
    name === 'pdfEncryptedError'
  ) {
    return new ResumeImportError('pdf_encrypted', detail);
  }
  if (
    [
      'InvalidPDFException',
      'MissingPDFException',
      'FormatError',
      'UnknownErrorException',
      'AbortException',
    ].includes(name) ||
    /invalid pdf|not a pdf|pdf structure|xref|eof|unexpected end|may not be a pdf|format error/i.test(
      detail
    )
  ) {
    return new ResumeImportError('pdf_corrupted', detail);
  }
  // Not a PDF fault we recognise: report it as an internal read failure.
  return new ResumeImportError('read_failed', detail);
}

/** Reasons for errors thrown by the single-request parser in `services/resume`. */
export function legacyParseReason(message: string): ResumeImportReason | null {
  if (/too large|maximum size/i.test(message)) return 'file_too_large';
  if (/unsupported resume file type/i.test(message)) return 'unsupported_type';
  if (/password|encrypt/i.test(message)) return 'pdf_encrypted';
  return null;
}
