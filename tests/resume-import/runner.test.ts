import assert from 'node:assert/strict';

import {
  computeImportProgress,
  createImportRunner,
  localFileProblem,
  type ResumeImportSnapshot,
} from '@/shared/blocks/resume/import/import-runner';
import { ImportRequestError } from '@/shared/blocks/resume/import/import-client';
import type {
  ResumeImportInspection,
  ResumeImportLang,
  ResumeImportOcrPage,
  ResumeImportPageInfo,
} from '@/shared/services/resume-import/types';

// The runner is exercised with a scripted API: no network, no PDFs, no OCR.

type Inspect = (file: File) => Promise<ResumeImportInspection>;
type Ocr = (
  page: number,
  lang: ResumeImportLang
) => Promise<ResumeImportOcrPage>;

/** A scripted API that also records which page was requested in which language. */
function fakeApi(inspect: Inspect, ocr: Ocr) {
  const calls: Array<{ page: number; lang: ResumeImportLang }> = [];
  const state = { inspectCount: 0, calls };
  const api = {
    async inspect(
      file: File,
      options: { onProgress?: (p: { ratio: number }) => void }
    ) {
      state.inspectCount += 1;
      options.onProgress?.({ ratio: 0.5 });
      options.onProgress?.({ ratio: 1 });
      return inspect(file);
    },
    async ocr(
      file: File,
      page: number,
      options: { lang?: ResumeImportLang; onProgress?: (p: { ratio: number }) => void }
    ) {
      calls.push({ page, lang: options.lang ?? 'chi_sim' });
      options.onProgress?.({ ratio: 0.4 });
      return ocr(page, options.lang ?? 'chi_sim');
    },
  };
  return {
    api,
    calls,
    get inspectCount() {
      return state.inspectCount;
    },
  };
}

const textPage = (page: number, text: string): ResumeImportPageInfo => ({
  page,
  chars: text.length,
  needsOcr: false,
  text,
});

const scanPage = (page: number): ResumeImportPageInfo => ({
  page,
  chars: 0,
  needsOcr: true,
  text: '',
});

function inspection(
  pages: ResumeImportPageInfo[],
  extra: Partial<ResumeImportInspection> = {}
): ResumeImportInspection {
  return {
    kind: 'pdf',
    fileName: 'resume.pdf',
    sizeBytes: 1000,
    totalPages: pages.length,
    pages,
    text: pages
      .filter((page) => !page.needsOcr)
      .map((page) => page.text ?? '')
      .join('\n'),
    ocrPages: pages.filter((page) => page.needsOcr).map((page) => page.page),
    skippedOcrPages: [],
    truncated: false,
    maxOcrPages: 20,
    maxPdfPages: 60,
    ocrAvailable: true,
    languages: ['chi_sim', 'eng'],
    ...extra,
  };
}

const ocrPage = (page: number, text: string, extra = {}) =>
  ({ page, text, confidence: 88, lowConfidence: [], lang: 'chi_sim', durationMs: 10, ...extra }) as ResumeImportOcrPage;

const pdf = (name = 'resume.pdf') =>
  new File(['%PDF-1.4'], name, { type: 'application/pdf' });

function track(runner: ReturnType<typeof createImportRunner>) {
  const seen: ResumeImportSnapshot[] = [];
  runner.subscribe((snapshot) => seen.push(snapshot));
  return seen;
}

async function checkTextPdf() {
  const { api } = fakeApi(
    async () =>
      inspection([
        textPage(1, '林知遥\n数据分析师'),
        textPage(2, '工作经历\n虚构科技有限公司 数据分析师'),
      ]),
    async () => {
      throw new Error('a text PDF must not be sent to OCR');
    }
  );
  const runner = createImportRunner({ file: pdf(), api, locale: 'zh', organizeMs: 0 });
  const seen = track(runner);
  await runner.start();
  const final = runner.getSnapshot();
  assert.equal(final.status, 'review');
  assert.deepEqual(final.stages, {
    read: 'done',
    extract: 'done',
    ocr: 'skipped',
    structure: 'done',
  });
  assert.equal(final.progress, 100);
  assert.equal(final.source, 'text');
  assert.equal(
    final.text,
    '林知遥\n数据分析师\n工作经历\n虚构科技有限公司 数据分析师'
  );
  assert.equal(final.structure.nameCandidate, '林知遥');
  assert.equal(final.edited, false);

  // Every step is seen as "running" before it completes, so the stepper can
  // actually show progress.
  for (const stage of ['read', 'extract', 'structure'] as const) {
    assert.ok(
      seen.some(
        (snapshot) =>
          snapshot.status === 'running' && snapshot.stages[stage] === 'running'
      ),
      `${stage} is shown while it runs`
    );
  }
  const result = runner.confirm();
  assert.ok(result);
  assert.equal(result.source, 'text');
  assert.equal(result.confidence, null, 'an exact text layer has no confidence');
  assert.equal(result.fileName, 'resume.pdf');
  assert.equal(runner.getSnapshot().status, 'done');
  assert.equal(runner.confirm(), null, 'confirming twice gives nothing back');
}

async function checkScannedPdf() {
  const { api, calls } = fakeApi(
    async () => inspection([scanPage(1)], { text: '' }),
    async (page) =>
      ocrPage(page, '林知遥\n数据分析师\n虚构大学', {
        confidence: 81,
        lowConfidence: ['数据分祈师'],
      })
  );
  const runner = createImportRunner({ file: pdf(), api, locale: 'zh', organizeMs: 0 });
  const seen = track(runner);
  await runner.start();
  const final = runner.getSnapshot();
  assert.equal(final.status, 'review');
  assert.deepEqual(final.stages, { read: 'done', extract: 'done', ocr: 'done', structure: 'done' });
  assert.equal(final.source, 'ocr');
  assert.equal(final.text, '林知遥\n数据分析师\n虚构大学');
  assert.equal(final.ocrConfidence, 81);
  assert.deepEqual(final.lowConfidence, ['数据分祈师']);
  assert.deepEqual(calls, [{ page: 1, lang: 'chi_sim' }], 'Chinese UI, Chinese model');
  assert.equal(final.langAutomatic, true);

  const result = runner.confirm();
  assert.ok(result);
  assert.equal(result.confidence, 0.81);

  // Progress never goes backwards and ends at 100.
  let previous = 0;
  for (const snapshot of seen) {
    assert.ok(snapshot.progress >= previous, `progress ${snapshot.progress} >= ${previous}`);
    previous = snapshot.progress;
  }
  assert.equal(previous, 100);
  assert.ok(
    seen.some((snapshot) => snapshot.stage === 'ocr' && snapshot.progress > 22),
    'uploading a page to OCR moves the bar'
  );
}

async function checkMixedPdfKeepsPageOrder() {
  const { api, calls } = fakeApi(
    async () => inspection([textPage(1, '第一页 文字层'), scanPage(2), textPage(3, '第三页 文字层')]),
    async (page) => ocrPage(page, `第${page}页 OCR`)
  );
  const runner = createImportRunner({ file: pdf(), api, organizeMs: 0 });
  await runner.start();
  assert.deepEqual(calls, [{ page: 2, lang: 'chi_sim' }], 'only the scanned page is OCRed');
  assert.equal(runner.getSnapshot().text, '第一页 文字层\n第2页 OCR\n第三页 文字层');
  assert.equal(runner.getSnapshot().source, 'mixed');
}

async function checkPageFailureAndRecovery() {
  let failPage2 = true;
  const { api, calls } = fakeApi(
    async () => inspection([scanPage(1), scanPage(2), scanPage(3)]),
    async (page) => {
      if (page === 2 && failPage2) {
        throw new ImportRequestError('ocr_empty_page', 'Page 2 produced no text', 422);
      }
      return ocrPage(page, `第${page}页`);
    }
  );
  const runner = createImportRunner({
    file: pdf(),
    api,
    organizeMs: 0,
  });
  await runner.start();
  const failed = runner.getSnapshot();
  assert.equal(failed.status, 'failed');
  assert.equal(failed.error?.reason, 'ocr_empty_page');
  assert.equal(failed.error?.stage, 'ocr');
  assert.equal(failed.error?.page, 2);
  assert.equal(failed.error?.retryable, true);
  assert.deepEqual(
    failed.pages.map((page) => page.status),
    ['done', 'failed', 'pending'],
    'pages already read are kept, later pages wait'
  );
  assert.deepEqual(calls.map((call) => call.page), [1, 2], 'the flow stops at the failed page');

  // Retrying reads the failed page again and then continues; page 1 is not
  // sent to the server a second time.
  failPage2 = false;
  await runner.retryPage(2);
  assert.equal(runner.getSnapshot().status, 'review');
  assert.equal(runner.getSnapshot().text, '第1页\n第2页\n第3页');
  assert.deepEqual(calls.map((call) => call.page), [1, 2, 2, 3]);
}

async function checkSkipFailedPage() {
  const { api } = fakeApi(
    async () => inspection([textPage(1, '教育背景 虚构大学'), scanPage(2)]),
    async () => {
      throw new ImportRequestError('ocr_empty_page', 'blank', 422);
    }
  );
  const runner = createImportRunner({ file: pdf(), api, organizeMs: 0 });
  await runner.start();
  assert.equal(runner.getSnapshot().error?.page, 2);
  runner.skipPage(2);
  const final = runner.getSnapshot();
  assert.equal(final.status, 'review');
  assert.equal(final.text, '教育背景 虚构大学');
  assert.ok(final.notes.includes('page_skipped'));
  assert.equal(final.source, 'text');
}

async function checkInspectFailure() {
  let attempts = 0;
  let encrypted = true;
  const server = fakeApi(
    async () => {
      attempts += 1;
      if (encrypted) {
        throw new ImportRequestError('pdf_encrypted', 'PasswordException', 400);
      }
      return inspection([textPage(1, '解密后的简历')]);
    },
    async () => {
      throw new Error('not reached');
    }
  );
  const runner = createImportRunner({
    file: pdf(),
    api: server.api,
    organizeMs: 0,
  });
  await runner.start();
  const failed = runner.getSnapshot();
  assert.equal(failed.status, 'failed');
  assert.equal(failed.stage, 'extract');
  assert.equal(failed.stages.read, 'done', 'the upload itself succeeded');
  assert.equal(failed.stages.extract, 'failed');
  assert.equal(failed.error?.retryable, false, 'a password cannot be retried away');

  encrypted = false;
  await runner.retry();
  assert.equal(server.inspectCount, 2, 'retrying an inspection starts over');
  assert.equal(attempts, 2);
  assert.equal(runner.getSnapshot().text, '解密后的简历');
}

async function checkUnknownError() {
  const { api } = fakeApi(
    async () => {
      throw new TypeError('boom');
    },
    async () => ocrPage(1, 'x')
  );
  const runner = createImportRunner({ file: pdf(), api, organizeMs: 0 });
  await runner.start();
  assert.equal(runner.getSnapshot().error?.reason, 'read_failed');
  assert.equal(runner.getSnapshot().error?.detail, 'boom');
  assert.equal(runner.getSnapshot().error?.retryable, true);
}

async function checkLocalProblems() {
  assert.equal(localFileProblem(pdf()), null);
  assert.equal(
    localFileProblem(new File([], 'empty.pdf', { type: 'application/pdf' }))?.reason,
    'file_empty'
  );
  assert.equal(
    localFileProblem(
      new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'big.pdf', { type: 'application/pdf' })
    )?.reason,
    'file_too_large'
  );
  assert.equal(
    localFileProblem(new File(['x'], 'old.doc', { type: 'application/msword' }))?.reason,
    'unsupported_type'
  );

  const server = fakeApi(
    async () => inspection([textPage(1, 'x')]),
    async () => ocrPage(1, 'x')
  );
  const runner = createImportRunner({
    file: new File([], 'empty.pdf', { type: 'application/pdf' }),
    api: server.api,
    organizeMs: 0,
  });
  await runner.start();
  assert.equal(runner.getSnapshot().status, 'failed');
  assert.equal(runner.getSnapshot().error?.reason, 'file_empty');
  assert.equal(runner.getSnapshot().error?.retryable, false);
  assert.equal(server.inspectCount, 0, 'an empty file is never uploaded');
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function checkCancelAndResume() {
  const gate = deferred<ResumeImportOcrPage>();
  let pageTwoRequests = 0;
  const { api, calls } = fakeApi(
    async () => inspection([scanPage(1), scanPage(2)]),
    (page) => {
      if (page === 1) return Promise.resolve(ocrPage(1, '第1页'));
      // The first request for page 2 hangs; the retry gets a fresh answer.
      pageTwoRequests += 1;
      return pageTwoRequests === 1
        ? gate.promise
        : Promise.resolve(ocrPage(2, '第2页'));
    }
  );
  const runner = createImportRunner({ file: pdf(), api, organizeMs: 0 });
  const running = runner.start();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(calls.map((call) => call.page), [1, 2]);
  assert.equal(runner.getSnapshot().pages[1].status, 'running');

  runner.cancel();
  assert.equal(runner.getSnapshot().status, 'cancelled');
  assert.deepEqual(
    runner.getSnapshot().pages.map((page) => page.status),
    ['done', 'pending'],
    'the page that was being read goes back in the queue'
  );

  // The answer to the cancelled request arrives late and is ignored.
  gate.resolve(ocrPage(2, '迟到的结果'));
  await running;
  assert.equal(runner.getSnapshot().status, 'cancelled');
  assert.equal(runner.getSnapshot().text, '');

  await runner.retry();
  const final = runner.getSnapshot();
  assert.equal(final.status, 'review');
  assert.equal(final.text, '第1页\n第2页');
  assert.deepEqual(calls.map((call) => call.page), [1, 2, 2], 'page 1 is still kept');
}

async function checkOverrides() {
  const { api, calls } = fakeApi(
    async () => inspection([textPage(1, '乱码文字层'), scanPage(2)]),
    async (page, lang) => ocrPage(page, `第${page}页 ${lang}`, { lang })
  );
  const runner = createImportRunner({ file: pdf(), api, organizeMs: 0 });
  await runner.start();
  assert.equal(runner.getSnapshot().text, '乱码文字层\n第2页 chi_sim');

  // A page whose text layer looks wrong can be read with OCR instead.
  await runner.forceOcr(1);
  assert.equal(runner.getSnapshot().status, 'review');
  assert.equal(runner.getSnapshot().text, '第1页 chi_sim\n第2页 chi_sim');
  assert.equal(runner.getSnapshot().pages[0].source, 'ocr');

  // The wrong language can be switched and every scanned page read again.
  runner.setLang('eng');
  assert.equal(runner.getSnapshot().langAutomatic, false);
  await runner.reOcr();
  assert.equal(runner.getSnapshot().text, '第1页 eng\n第2页 eng');
  assert.deepEqual(calls, [
    { page: 2, lang: 'chi_sim' },
    { page: 1, lang: 'chi_sim' },
    { page: 1, lang: 'eng' },
    { page: 2, lang: 'eng' },
  ]);
}

async function checkCorrections() {
  const { api } = fakeApi(
    async () => inspection([scanPage(1)]),
    async (page) => ocrPage(page, '林知遥\n数据分祈师')
  );
  const runner = createImportRunner({ file: pdf(), api, organizeMs: 0 });
  await runner.start();
  runner.setText('林知遥\n数据分析师');
  const edited = runner.getSnapshot();
  assert.equal(edited.edited, true);
  assert.equal(edited.text, '林知遥\n数据分析师');
  assert.equal(edited.structure.lineCount, 2);
  assert.equal(runner.confirm()?.text, '林知遥\n数据分析师', 'the correction is what is used');

  runner.resetText();
  assert.equal(runner.getSnapshot().text, '林知遥\n数据分祈师');
  assert.equal(runner.getSnapshot().edited, false);
}

async function checkLimits() {
  // OCR switched off: the scanned page is lost, the text layer is still used.
  const off = fakeApi(
    async () =>
      inspection([textPage(1, '第一页'), scanPage(2)], { ocrAvailable: false }),
    async () => {
      throw new Error('OCR is off');
    }
  );
  const offRunner = createImportRunner({ file: pdf(), api: off.api, organizeMs: 0 });
  await offRunner.start();
  assert.equal(offRunner.getSnapshot().status, 'review');
  assert.equal(offRunner.getSnapshot().text, '第一页');
  assert.ok(offRunner.getSnapshot().notes.includes('ocr_unavailable'));
  assert.equal(off.calls.length, 0);

  // More scanned pages than one import may read.
  const limited = fakeApi(
    async () =>
      inspection([scanPage(1), scanPage(2), scanPage(3)], {
        skippedOcrPages: [3],
        truncated: true,
        totalPages: 61,
      }),
    async (page) => ocrPage(page, `第${page}页`)
  );
  const limitedRunner = createImportRunner({ file: pdf(), api: limited.api, organizeMs: 0 });
  await limitedRunner.start();
  const final = limitedRunner.getSnapshot();
  assert.equal(final.status, 'review');
  assert.equal(final.ocrOverLimit, 1);
  assert.equal(final.pages[2].status, 'skipped');
  assert.deepEqual([...final.notes].sort(), ['ocr_skipped', 'truncated']);
  assert.deepEqual(limited.calls.map((call) => call.page), [1, 2]);
}

async function checkLanguageDefaults() {
  for (const [locale, lang] of [
    ['zh', 'chi_sim'],
    ['en', 'eng'],
  ] as const) {
    const { api } = fakeApi(
      async () => inspection([scanPage(1)]),
      async (page) => ocrPage(page, 'x')
    );
    const runner = createImportRunner({ file: pdf(), api, locale, organizeMs: 0 });
    await runner.start();
    assert.equal(runner.getSnapshot().lang, lang);
    assert.equal(runner.getSnapshot().langAutomatic, true);
  }
  const { api } = fakeApi(
    async () => inspection([scanPage(1)]),
    async (page) => ocrPage(page, 'x')
  );
  const explicit = createImportRunner({ file: pdf(), api, lang: 'eng', locale: 'zh', organizeMs: 0 });
  await explicit.start();
  assert.equal(explicit.getSnapshot().lang, 'eng');
  assert.equal(explicit.getSnapshot().langAutomatic, false);
}

async function checkDocuments() {
  const { api } = fakeApi(
    async () =>
      inspection([textPage(1, '虚构候选人\n技能：Excel')], {
        kind: 'document',
        document: { confidence: 0.92, warnings: ['One image was ignored'] },
      }),
    async () => {
      throw new Error('a Word file is never OCRed');
    }
  );
  const runner = createImportRunner({
    file: new File(['x'], 'resume.docx'),
    api,
    organizeMs: 0,
  });
  await runner.start();
  const final = runner.getSnapshot();
  assert.equal(final.source, 'document');
  assert.equal(final.stages.ocr, 'skipped');
  const result = runner.confirm();
  assert.equal(result?.confidence, 0.92);
  assert.deepEqual(result?.warnings, ['One image was ignored']);
}

function checkProgressFormula() {
  const base = {
    status: 'running' as const,
    uploadRatio: 0,
    pages: [],
  };
  assert.equal(computeImportProgress({ ...base, stage: 'read' }), 0);
  assert.equal(
    computeImportProgress({
      ...base,
      stage: 'read',
      uploadRatio: 0.5,
      pages: [{ ...scanState(1), status: 'pending' }],
    }),
    7
  );
  assert.equal(
    computeImportProgress({
      ...base,
      stage: 'ocr',
      pages: [
        { ...scanState(1), status: 'done' },
        { ...scanState(2), status: 'running' },
      ],
    }),
    55
  );
  assert.equal(
    computeImportProgress({
      ...base,
      status: 'review',
      stage: 'structure',
    }),
    100
  );
}

function scanState(page: number) {
  return {
    page,
    needsOcr: true,
    status: 'pending' as const,
    source: null,
    text: '',
    confidence: null,
    lowConfidence: [],
    durationMs: null,
  };
}

async function main() {
  await checkTextPdf();
  await checkScannedPdf();
  await checkMixedPdfKeepsPageOrder();
  await checkPageFailureAndRecovery();
  await checkSkipFailedPage();
  await checkInspectFailure();
  await checkUnknownError();
  await checkLocalProblems();
  await checkCancelAndResume();
  await checkOverrides();
  await checkCorrections();
  await checkLimits();
  await checkLanguageDefaults();
  await checkDocuments();
  checkProgressFormula();
  console.log('import runner tests passed');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
