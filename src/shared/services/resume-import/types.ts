/**
 * Staged resume import: detect the text layer of a PDF page by page, and fall
 * back to local OCR only for the pages that need it.
 *
 * This module is intentionally outside `services/resume/`: it only orchestrates
 * reading the file and never touches scoring or prompt logic.
 */

export type ResumeImportReason =
  | 'file_missing'
  | 'file_empty'
  | 'file_too_large'
  | 'unsupported_type'
  | 'not_a_pdf'
  | 'read_failed'
  | 'pdf_encrypted'
  | 'pdf_corrupted'
  | 'pdf_no_pages'
  | 'page_out_of_range'
  | 'ocr_disabled'
  | 'ocr_language_unsupported'
  | 'ocr_language_unavailable'
  | 'ocr_engine_failed'
  | 'ocr_empty_page'
  | 'ocr_busy'
  | 'ocr_timeout';

export type ResumeImportFileKind = 'pdf' | 'image' | 'document' | 'text';

export type ResumeImportLang = 'chi_sim' | 'eng';

export interface ResumeImportPageInfo {
  /** 1-based page number. */
  page: number;
  /** Letters, digits and Han characters found in the text layer. */
  chars: number;
  needsOcr: boolean;
  /** This page's text layer, so OCR pages can be merged back in page order. */
  text?: string;
}

export interface ResumeImportInspection {
  kind: ResumeImportFileKind;
  fileName: string;
  sizeBytes: number;
  /** Total page count (1 for images and non-PDF documents). */
  totalPages: number;
  pages: ResumeImportPageInfo[];
  /** Text layer of every page that has one, in page order. Empty for images. */
  text: string;
  /** Pages the caller should send to `ocr`, in ascending order. */
  ocrPages: number[];
  /** Pages beyond `maxOcrPages` that also need OCR but were left out. */
  skippedOcrPages: number[];
  /** Only the first `maxPdfPages` were inspected. */
  truncated: boolean;
  maxOcrPages: number;
  maxPdfPages: number;
  /** False when the deployment switched local OCR off. */
  ocrAvailable: boolean;
  /** OCR languages the server accepts. */
  languages: ResumeImportLang[];
  /** Present for DOCX and plain text, which are read in the same request. */
  document?: {
    confidence: number;
    warnings: string[];
  };
}

export interface ResumeImportOcrPage {
  page: number;
  text: string;
  /** Mean word confidence, 0-100. */
  confidence: number;
  /** Words the engine was unsure about; the UI asks the user to check them. */
  lowConfidence: string[];
  lang: ResumeImportLang;
  durationMs: number;
}

export const RESUME_IMPORT_MAX_BYTES = 10 * 1024 * 1024;
export const RESUME_IMPORT_MAX_OCR_PAGES = 20;
export const RESUME_IMPORT_MAX_PDF_PAGES = 60;
/** A4 at about 240 DPI; OCR time barely depends on this, accuracy does. */
export const RESUME_IMPORT_OCR_WIDTH = 2000;
export const RESUME_IMPORT_LANGS: ResumeImportLang[] = ['chi_sim', 'eng'];
