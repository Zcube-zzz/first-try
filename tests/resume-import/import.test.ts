import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { POST as parsePost } from '@/app/api/resume/parse/route';
import { Document, Packer, Paragraph } from 'docx';

import {
  inspectResumeFile,
  ocrResumeFilePage,
  releaseOcrWorker,
  ResumeImportError,
} from '@/shared/services/resume-import';
import type { ResumeImportLang } from '@/shared/services/resume-import/types';

import { buildMinimalPdf } from './helpers/minimal-pdf';

// Real PDFs and photos, real pdf.js rendering, real local OCR. OCR needs the
// tesseract language models: set RESUMEFIT_OCR_LANG_PATH to a directory holding
// chi_sim.traineddata.gz and eng.traineddata.gz (4.0.0_best_int), or let the
// loader download them from its mirrors into the cache directory.

const fixtureDir = path.resolve('tests/fixtures/resume-import');
const fixture = (name: string, type = 'application/pdf') =>
  new File([readFileSync(path.join(fixtureDir, name))], name, { type });

/** Letters, digits and Han only: dashes and full-width variants are noise here. */
function squash(text: string) {
  return Array.from(text.replace(/[^\p{Script=Han}\p{Script=Latin}0-9]/gu, ''));
}

function levenshtein(a: string[], b: string[]) {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    previous = current;
  }
  return previous[b.length];
}

/** Character error rate against the ground truth, ignoring punctuation and whitespace. */
function cer(text: string, truthFile: string) {
  const truth = squash(readFileSync(path.join(fixtureDir, truthFile), 'utf8'));
  return levenshtein(squash(text), truth) / truth.length;
}

async function failure(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    assert.ok(
      error instanceof ResumeImportError,
      `ResumeImportError, got ${String(error)}`
    );
    return error;
  }
  throw new Error('expected the import to fail');
}

const lines = (text: string) =>
  text.split('\n').filter((line) => line.trim()).length;

async function checkInspection() {
  const text = await inspectResumeFile(fixture('resume-text.pdf'));
  assert.equal(text.kind, 'pdf');
  assert.equal(text.totalPages, 1);
  assert.deepEqual(text.ocrPages, []);
  assert.equal(text.truncated, false);
  assert.equal(
    cer(text.text, 'truth.txt'),
    0,
    'the text layer is read verbatim'
  );
  assert.doesNotMatch(
    text.text,
    /[\u2e80-\u2fdf]/,
    'no look-alike Kangxi radicals leak in'
  );
  assert.match(text.text, /lin\.zhiyao@example\.com/);
  assert.equal(lines(text.text), 24);

  const twoPages = await inspectResumeFile(fixture('resume-text-2p.pdf'));
  assert.equal(twoPages.totalPages, 2);
  assert.deepEqual(
    twoPages.pages.map((page) => page.needsOcr),
    [false, false]
  );
  assert.deepEqual(twoPages.ocrPages, []);
  assert.match(twoPages.text, /英语可作为工作语言/);

  // Printed by a browser: its glyph-based ToUnicode map turns 户 into 戶 and
  // 页 into ⻚. Nothing structural is lost and no radicals leak through.
  const browser = await inspectResumeFile(fixture('resume-text-browser.pdf'));
  assert.deepEqual(browser.ocrPages, []);
  assert.ok(
    cer(browser.text, 'truth.txt') < 0.02,
    'a few variant characters at most'
  );
  assert.doesNotMatch(browser.text, /[\u2e80-\u2fdf]/);
  assert.equal(lines(browser.text), 24);

  const scanned = await inspectResumeFile(fixture('resume-scanned.pdf'));
  assert.deepEqual(scanned.ocrPages, [1], 'a scan has no text layer to use');
  assert.equal(scanned.text, '');

  const mixed = await inspectResumeFile(fixture('resume-mixed.pdf'));
  assert.deepEqual(mixed.ocrPages, [2], 'only the scanned page goes to OCR');
  assert.ok(
    cer(mixed.text, 'truth.txt') < 0.02,
    'page 1 comes from the text layer'
  );

  const image = await inspectResumeFile(fixture('scan-en.jpg', 'image/jpeg'));
  assert.equal(image.kind, 'image');
  assert.deepEqual(image.ocrPages, [1]);

  const many = await inspectResumeFile(
    new File([buildMinimalPdf(61)], 'many.pdf', { type: 'application/pdf' })
  );
  assert.equal(many.totalPages, 61);
  assert.equal(many.pages.length, 60, 'inspection is capped');
  assert.equal(many.truncated, true);
  assert.equal(
    many.pages.every((page) => !page.needsOcr),
    true
  );

  const blank = await inspectResumeFile(
    new File([buildMinimalPdf(1, '')], 'blank.pdf', { type: 'application/pdf' })
  );
  assert.deepEqual(blank.ocrPages, [1], 'a page without text needs OCR');

  const docx = await Packer.toBuffer(
    new Document({
      sections: [
        {
          children: [
            new Paragraph('虚构候选人'),
            new Paragraph('教育背景：虚构大学，信息管理专业'),
            new Paragraph('技能：Excel、基础 SQL。'),
          ],
        },
      ],
    })
  );
  const document = await inspectResumeFile(
    // Copy into a plain ArrayBuffer: Node's Buffer is not a BlobPart for TypeScript.
    new File([new Uint8Array(docx)], 'resume.docx', {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    })
  );
  assert.equal(document.kind, 'document');
  assert.match(document.text, /虚构候选人[\s\S]*基础 SQL/);
  assert.equal(document.document?.confidence, 0.92);
  assert.deepEqual(document.ocrPages, []);

  const textFile = await inspectResumeFile(fixture('truth.txt', 'text/plain'));
  assert.equal(textFile.kind, 'text');
  assert.match(textFile.text, /林知遥/);
}

async function checkFailures() {
  assert.equal(
    (await failure(inspectResumeFile(fixture('resume-encrypted.pdf')))).reason,
    'pdf_encrypted'
  );
  assert.equal(
    (await failure(inspectResumeFile(fixture('truth.txt')))).reason,
    'not_a_pdf',
    'a text file renamed to .pdf'
  );
  const truncated = readFileSync(path.join(fixtureDir, 'resume-text.pdf'));
  assert.equal(
    (
      await failure(
        inspectResumeFile(
          new File([truncated.subarray(0, 40_000)], 'broken.pdf', {
            type: 'application/pdf',
          })
        )
      )
    ).reason,
    'pdf_corrupted'
  );
  assert.equal(
    (
      await failure(
        inspectResumeFile(
          new File([], 'empty.pdf', { type: 'application/pdf' })
        )
      )
    ).reason,
    'file_empty'
  );
  assert.equal(
    (
      await failure(
        inspectResumeFile(
          new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'huge.pdf', {
            type: 'application/pdf',
          })
        )
      )
    ).reason,
    'file_too_large'
  );
  assert.equal(
    (
      await failure(
        inspectResumeFile(
          new File(['x'], 'setup.exe', { type: 'application/x-msdownload' })
        )
      )
    ).reason,
    'unsupported_type'
  );
  assert.equal(
    (
      await failure(
        inspectResumeFile(
          new File(['x'], 'old.doc', { type: 'application/msword' })
        )
      )
    ).reason,
    'unsupported_type',
    'legacy .doc needs converting first'
  );
  for (const page of [0, -1, 1.5, NaN]) {
    assert.equal(
      (await failure(ocrResumeFilePage(fixture('resume-scanned.pdf'), page)))
        .reason,
      'page_out_of_range'
    );
  }
  assert.equal(
    (await failure(ocrResumeFilePage(fixture('resume-scanned.pdf'), 2))).reason,
    'page_out_of_range'
  );
  assert.equal(
    (await failure(ocrResumeFilePage(fixture('truth.txt', 'text/plain'), 1)))
      .reason,
    'unsupported_type',
    'documents without pages are never OCRed'
  );
}

interface Sample {
  label: string;
  file: File;
  page: number;
  lang: ResumeImportLang;
  truth: string;
  maxCer: number;
}

const samples: Sample[] = [
  {
    label: 'scanned page (Chinese)',
    file: fixture('resume-scanned.pdf'),
    page: 1,
    lang: 'chi_sim',
    truth: 'truth.txt',
    maxCer: 0.08,
  },
  {
    label: 'phone photo with skew, noise and shadow',
    file: fixture('resume-photo.pdf'),
    page: 1,
    lang: 'chi_sim',
    truth: 'truth.txt',
    maxCer: 0.1,
  },
  {
    label: 'sparse last page of a mixed PDF',
    file: fixture('resume-mixed.pdf'),
    page: 2,
    lang: 'chi_sim',
    truth: 'truth-mixed-page2.txt',
    maxCer: 0.08,
  },
  {
    label: 'English resume photo',
    file: fixture('scan-en.jpg', 'image/jpeg'),
    page: 1,
    lang: 'eng',
    truth: 'truth-en.txt',
    maxCer: 0.03,
  },
];

async function checkOcr() {
  for (const sample of samples) {
    const result = await ocrResumeFilePage(sample.file, sample.page, {
      lang: sample.lang,
    });
    const rate = cer(result.text, sample.truth);
    assert.ok(
      rate <= sample.maxCer,
      `${sample.label}: CER ${rate} <= ${sample.maxCer}`
    );
    assert.equal(result.lang, sample.lang);
    assert.ok(
      result.confidence >= 70,
      `${sample.label}: confidence ${result.confidence}`
    );
    assert.ok(result.durationMs > 0);
    assert.ok(result.durationMs < 90_000, `${sample.label} finished in time`);
    console.log(
      `  ${sample.label.padEnd(42)} CER ${(rate * 100).toFixed(1)}%  confidence ${result.confidence}  ${result.durationMs} ms`
    );
  }

  const scan = await ocrResumeFilePage(fixture('resume-scanned.pdf'), 1, {
    lang: 'chi_sim',
  });
  assert.equal(
    lines(scan.text),
    24,
    'every line of the scan is on its own line'
  );
  assert.match(scan.text, /138-0000-0000/, 'the phone number survives');
  assert.match(scan.text, /lin\.zhiyao@example\.com/, 'the email survives');
  assert.ok(
    scan.lowConfidence.length > 0,
    'unsure words are reported for the review screen'
  );
  assert.ok(
    scan.lowConfidence.some((word) => /14\.0|4\.59/.test(word)),
    `the digit slips are flagged: ${scan.lowConfidence.join(', ')}`
  );

  // The UI locale picks the language when the caller does not.
  assert.equal(
    (
      await ocrResumeFilePage(fixture('scan-en.jpg', 'image/jpeg'), 1, {
        locale: 'en',
      })
    ).lang,
    'eng'
  );
  assert.equal(
    (
      await ocrResumeFilePage(fixture('resume-scanned.pdf'), 1, {
        locale: 'zh',
      })
    ).lang,
    'chi_sim'
  );
}

async function checkRoute() {
  const post = (fields: Record<string, string | Blob>) =>
    parsePost(
      new Request('http://test/api/resume/parse', {
        method: 'POST',
        body: Object.entries(fields).reduce((form, [key, value]) => {
          form.append(key, value);
          return form;
        }, new FormData()),
      })
    );

  const inspected = await post({
    stage: 'inspect',
    file: fixture('resume-scanned.pdf'),
  });
  assert.equal(inspected.status, 200);
  const inspectedJson = await inspected.json();
  assert.equal(inspectedJson.code, 0);
  assert.deepEqual(inspectedJson.data.ocrPages, [1]);
  assert.equal(inspectedJson.data.ocrAvailable, true);

  const missing = await post({});
  assert.equal(missing.status, 400);
  assert.equal((await missing.json()).data.reason, 'file_missing');

  const refused = await post({
    stage: 'ocr',
    file: fixture('truth.txt', 'text/plain'),
    page: '1',
  });
  assert.equal(refused.status, 400);
  assert.equal((await refused.json()).data.reason, 'unsupported_type');

  // Without a stage the endpoint still reads a whole file in one request.
  const legacy = await post({ file: fixture('truth.txt', 'text/plain') });
  assert.equal(legacy.status, 200);
  const legacyJson = await legacy.json();
  assert.equal(legacyJson.code, 0);
  assert.match(legacyJson.data.text, /林知遥/);

  const legacyFailure = await post({
    file: new File(['x'], 'setup.exe', { type: 'application/x-msdownload' }),
  });
  assert.equal(legacyFailure.status, 400);
  assert.equal((await legacyFailure.json()).data.reason, 'unsupported_type');
}

async function checkIncompatibleModel() {
  // Optional: point at float "best" models, which the WASM core cannot run.
  const floatPath = process.env.RESUMEFIT_FLOAT_LANG_PATH;
  if (!floatPath) {
    console.log(
      '  incompatible-model check skipped (set RESUMEFIT_FLOAT_LANG_PATH to enable)'
    );
    return;
  }
  const previous = process.env.RESUMEFIT_OCR_LANG_PATH;
  process.env.RESUMEFIT_OCR_LANG_PATH = floatPath;
  try {
    await releaseOcrWorker();
    const error = await failure(
      ocrResumeFilePage(fixture('resume-scanned.pdf'), 1, { lang: 'chi_sim' })
    );
    assert.equal(
      error.reason,
      'ocr_engine_failed',
      'a broken engine is not reported as a blank page'
    );
  } finally {
    if (previous === undefined) delete process.env.RESUMEFIT_OCR_LANG_PATH;
    else process.env.RESUMEFIT_OCR_LANG_PATH = previous;
    await releaseOcrWorker();
  }
}

async function main() {
  for (const key of ['EVOLINK_API_KEY', 'OPENROUTER_API_KEY']) {
    if (process.env[key])
      throw new Error(
        `${key} is set; this test must stay offline for AI calls`
      );
    delete process.env[key];
  }
  const previousFetch = globalThis.fetch;
  // No AI provider may be called; the OCR model loader gets its own fetch.
  globalThis.fetch = (async () => {
    throw new Error('Network is not allowed in this test');
  }) as typeof fetch;

  console.log('inspection');
  await checkInspection();
  console.log('failures');
  await checkFailures();
  console.log('route');
  await checkRoute();
  globalThis.fetch = previousFetch;
  console.log('OCR');
  await checkOcr();
  await checkIncompatibleModel();
  await releaseOcrWorker();
  console.log('resume-import integration tests passed');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
