import { respData, respErr } from '@/shared/lib/resp';
import { extractResumeTextFromFile } from '@/shared/services/resume/extract';
import {
  inspectResumeFile,
  ocrResumeFilePage,
  RESUME_IMPORT_HTTP_STATUS,
  ResumeImportError,
} from '@/shared/services/resume-import';
import { legacyParseReason } from '@/shared/services/resume-import/errors';
import {
  clientKeyFromHeaders,
  createSlidingWindowLimiter,
} from '@/shared/services/resume-import/rate-limit';

export const runtime = 'nodejs';

// Kept on globalThis so a warm server instance keeps its budget between
// requests; it resets on every cold start, like everything else on serverless.
const globalStore = globalThis as typeof globalThis & {
  __resumeOcrLimiter?: ReturnType<typeof createSlidingWindowLimiter>;
};
const ocrLimiter = (globalStore.__resumeOcrLimiter ??=
  createSlidingWindowLimiter({
    limit: 40,
    windowMs: 60_000,
  }));

function formValue(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === 'string' && value.trim() ? value.trim() : '';
}

function importFailure(error: ResumeImportError) {
  return Response.json(
    { code: -1, message: error.message, data: { reason: error.reason } },
    { status: RESUME_IMPORT_HTTP_STATUS[error.reason] }
  );
}

/**
 * One endpoint, three modes, so every import path shares the native PDF and
 * OCR binaries this route already ships (see `outputFileTracingIncludes`):
 *  - no `stage`: read the whole file in one request (previous behaviour);
 *  - `stage=inspect`: page-by-page text-layer report and OCR plan;
 *  - `stage=ocr&page=N`: local OCR of a single page.
 */
export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) throw new ResumeImportError('file_missing');

    const stage = formValue(formData, 'stage');
    if (stage === 'inspect') {
      return respData(await inspectResumeFile(file));
    }
    if (stage === 'ocr') {
      const decision = ocrLimiter.hit(clientKeyFromHeaders(request.headers));
      if (!decision.allowed) {
        return Response.json(
          {
            code: -1,
            message: 'Too many OCR requests, retry shortly',
            data: { reason: 'ocr_busy', retryAfterMs: decision.retryAfterMs },
          },
          { status: RESUME_IMPORT_HTTP_STATUS.ocr_busy }
        );
      }
      return respData(
        await ocrResumeFilePage(file, Number(formValue(formData, 'page')), {
          lang: formValue(formData, 'lang'),
          locale: formValue(formData, 'locale'),
        })
      );
    }

    return respData(await extractResumeTextFromFile(file));
  } catch (error) {
    if (error instanceof ResumeImportError) return importFailure(error);
    const message =
      error instanceof Error ? error.message : 'Resume parse failed';
    const reason = legacyParseReason(message);
    if (reason) {
      return Response.json(
        { code: -1, message, data: { reason } },
        { status: RESUME_IMPORT_HTTP_STATUS[reason] }
      );
    }
    return respErr(message);
  }
}
