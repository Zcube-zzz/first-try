/**
 * Every string the import flow shows. Kept in one place so the Chinese and
 * English surfaces cannot drift apart.
 */

import type { ResumeImportFileKind } from '@/shared/services/resume-import/types';

export interface ImportCopy {
  dropTitle: string;
  dropHint: string;
  chooseFile: string;
  stages: Record<ImportStageName, string>;
  stageHints: Record<ImportStageName, string>;
  ocrPageHint: string;
  kinds: Record<ResumeImportFileKind, string>;
  scanningBadge: string;
  page: string;
  pageFromText: string;
  pageFromOcr: string;
  pagePending: string;
  pageSkipped: string;
  pageFailed: string;
  useOcr: string;
  retryPage: string;
  skipPage: string;
  retryStage: string;
  reviewTitle: string;
  edit: string;
  finishEdit: string;
  editLabel: string;
  source: Record<ImportSource, string>;
  confidence: string;
  outline: string;
  outlineMissing: string;
  lowConfidenceNote: string;
  numberNote: string;
  language: string;
  languages: Record<string, string>;
  reOcr: string;
  changeFile: string;
  confirm: string;
  cancel: string;
  cancelImport: string;
  pasteInstead: string;
  truncatedNote: string;
  skippedNote: string;
  ocrOffNote: string;
  emptyText: string;
  privacy: string;
  pageCount: string;
  pagesSummary: string;
  showPages: string;
  hidePages: string;
  overLimitPage: string;
  lowPageConfidence: string;
  detailLabel: string;
  retryIn: string;
  continueImport: string;
  undoEdit: string;
  editedNote: string;
  showAllLines: string;
  flowLabel: string;
  trySample: string;
  sampleText: string;
  sampleScan: string;
  sampleNote: string;
  sampleLoading: string;
  sampleError: string;
  stepsLabel: string;
  pageSkippedNote: string;
  legendLow: string;
  legendNumber: string;
  duration: string;
  uploadPercent: string;
  errors: Record<string, string>;
  suggestions: Record<string, string>;
  unknownError: string;
}

export type ImportStageName = 'read' | 'extract' | 'ocr' | 'structure';
export type ImportSource = 'text' | 'ocr' | 'mixed' | 'document';

export const IMPORT_STAGE_ORDER: ImportStageName[] = [
  'read',
  'extract',
  'ocr',
  'structure',
];

const stageNamesEn: Record<ImportStageName, string> = {
  read: 'Read file',
  extract: 'Extract text',
  ocr: 'OCR scan',
  structure: 'Organize',
};

function getEn(): ImportCopy {
  return {
    dropTitle: 'Drop your resume here, or click to choose a file',
    dropHint: 'PDF, DOCX, image or text, up to 10MB. Scanned PDFs are read with OCR.',
    chooseFile: 'Choose file',
    stages: stageNamesEn,
    stageHints: {
      read: 'Uploading your file',
      extract: 'Checking each page for a text layer',
      ocr: 'No text layer on every page, reading them with OCR',
      structure: 'Grouping the text into sections',
    },
    ocrPageHint: 'Reading page {page} of {total}',
    kinds: { pdf: 'PDF', image: 'Image', document: 'Word document', text: 'Text file' },
    scanningBadge: 'Scanned · OCR in progress',
    page: 'Page {page}',
    pageFromText: 'Text layer',
    pageFromOcr: 'OCR',
    pagePending: 'Waiting',
    pageSkipped: 'Skipped',
    pageFailed: 'Failed',
    useOcr: 'Read with OCR',
    retryPage: 'Retry page',
    skipPage: 'Skip page',
    retryStage: 'Retry this step',
    reviewTitle: 'Recognized text',
    edit: 'Correct',
    finishEdit: 'Done correcting',
    editLabel: 'Correct the recognized text',
    source: {
      text: 'From the text layer',
      ocr: 'From OCR',
      mixed: 'Text layer and OCR',
      document: 'Read from file',
    },
    confidence: 'OCR confidence {value}%',
    outline: '{sections} sections, {lines} lines',
    outlineMissing: 'No common section headings found. Check that the content is complete.',
    lowConfidenceNote:
      '{count} words were recognized with low confidence and are marked in yellow.',
    numberNote: 'Numbers, dates and percentages came from a scan. Check them before continuing.',
    language: 'OCR language',
    languages: { auto: 'Auto', chi_sim: '中文', eng: 'English' },
    reOcr: 'Read again',
    changeFile: 'Choose another file',
    confirm: 'Use this text',
    cancel: 'Cancel',
    cancelImport: 'Cancel import',
    pasteInstead: 'Paste text instead',
    truncatedNote: 'This file has {total} pages. Only the first {max} were read.',
    skippedNote:
      '{count} pages need OCR, which is above the limit of {max}. The remaining pages were skipped.',
    ocrOffNote: 'OCR is turned off on this deployment, so scanned pages cannot be read.',
    emptyText: 'No text was recognized.',
    privacy:
      'The file is sent to the server only to be read. The text is not written to the app database and stays in this tab.',
    pageCount: '{count} pages',
    pagesSummary: '{count} pages, all read from the text layer',
    showPages: 'Show pages',
    hidePages: 'Hide pages',
    overLimitPage: 'Over the per-import limit',
    lowPageConfidence: 'Low confidence. Check this page or read it again.',
    detailLabel: 'Technical details',
    retryIn: 'Try again in about {seconds} seconds.',
    continueImport: 'Continue import',
    undoEdit: 'Undo corrections',
    editedNote: 'You corrected the text. Reading a page again would replace your corrections.',
    showAllLines: 'Show all {count} lines',
    flowLabel: 'Resume import',
    trySample: 'No file at hand? Try the example',
    sampleText: 'Text PDF',
    sampleScan: 'Scanned PDF (OCR)',
    sampleNote: 'Both examples are fictional.',
    sampleLoading: 'Preparing…',
    sampleError: 'Could not load the sample file. Please try again.',
    stepsLabel: 'Import progress',
    pageSkippedNote: '{count} pages were skipped and will not be diagnosed.',
    legendLow: 'Low-confidence word',
    legendNumber: 'Number or date, check it',
    duration: '{seconds} seconds',
    uploadPercent: 'Uploading, {percent}%',
    errors: {
      file_missing: 'No file was received. Choose the file again.',
      file_empty: 'This file is empty.',
      file_too_large: 'This file is larger than 10MB. Compress it and try again.',
      unsupported_type:
        'This format is not supported. Upload a PDF, DOCX, JPG or PNG image, or a text file.',
      not_a_pdf: 'This is not a valid PDF. The extension may have been renamed.',
      pdf_encrypted: 'This PDF is password protected. Remove the password first.',
      pdf_corrupted: 'This PDF looks damaged and cannot be read.',
      pdf_no_pages: 'This PDF has no pages.',
      page_out_of_range: 'That page is outside the file.',
      ocr_disabled: 'OCR is turned off on this deployment.',
      ocr_language_unsupported: 'That OCR language is not supported.',
      ocr_language_unavailable:
        'The OCR language model could not be fetched (download timed out or no mirror answered).',
      ocr_engine_failed: 'The OCR engine failed to start.',
      ocr_empty_page:
        'No text was found on this page. It may be blank, or the photo too dark or blurred.',
      ocr_busy: 'Too many OCR requests. Try again in a moment.',
      ocr_timeout: 'OCR timed out on this page.',
      read_failed: 'The file could not be read.',
      network: 'The connection was interrupted. Check your network and try again.',
      timeout: 'The request timed out. Try again.',
      cancelled: 'Import cancelled.',
      http: 'The server returned an error.',
    },
    suggestions: {
      file: 'Try another file, or paste the resume text.',
      ocr: 'Retry, choose another OCR language, or paste the text.',
      paste: 'You can also paste the resume text instead.',
      pdf: 'Re-export the PDF, or paste the resume text.',
    },
    unknownError: 'Import failed. Try again.',
  };
}

function getZh(): ImportCopy {
  return {
    dropTitle: '拖拽简历到这里，或点击选择文件',
    dropHint: '支持 PDF、DOCX、图片、文本，最大 10MB；扫描版 PDF 会自动 OCR',
    chooseFile: '选择文件',
    stages: { read: '读取文件', extract: '提取文字', ocr: 'OCR 识别', structure: '结构化' },
    stageHints: {
      read: '正在上传文件',
      extract: '正在逐页检查文字层',
      ocr: '有页面没有文字层，正在用 OCR 识别',
      structure: '正在把内容整理成板块',
    },
    ocrPageHint: '正在识别第 {page} 页，共 {total} 页',
    kinds: { pdf: 'PDF', image: '图片', document: 'Word 文档', text: '文本文件' },
    scanningBadge: '扫描件 · OCR 识别中',
    page: '第 {page} 页',
    pageFromText: '文字层',
    pageFromOcr: 'OCR',
    pagePending: '等待',
    pageSkipped: '已跳过',
    pageFailed: '失败',
    useOcr: '改用 OCR',
    retryPage: '重试此页',
    skipPage: '跳过此页',
    retryStage: '重试此步骤',
    reviewTitle: '识别结果预览',
    edit: '修正',
    finishEdit: '完成修正',
    editLabel: '修正识别出的文字',
    source: {
      text: '来自文字层',
      ocr: '来自 OCR 识别',
      mixed: '文字层 + OCR',
      document: '从文件读取',
    },
    confidence: 'OCR 置信度 {value}%',
    outline: '识别到 {sections} 个板块、{lines} 行',
    outlineMissing: '没有找到常见的板块标题，请确认内容是否完整。',
    lowConfidenceNote: '有 {count} 处识别把握较低，已用黄色标出。',
    numberNote: '数字、日期和百分比来自扫描识别，请重点核对后再继续。',
    language: '识别语言',
    languages: { auto: '自动', chi_sim: '中文', eng: 'English' },
    reOcr: '重新识别',
    changeFile: '换一份文件',
    confirm: '使用这份内容',
    cancel: '取消',
    cancelImport: '取消导入',
    pasteInstead: '改为粘贴文本',
    truncatedNote: '文件共 {total} 页，只读取了前 {max} 页。',
    skippedNote: '有 {count} 页需要 OCR，超出单次上限 {max} 页，其余页面已跳过。',
    ocrOffNote: '当前部署关闭了 OCR，无法识别扫描页。',
    emptyText: '没有识别到文字。',
    privacy:
      '文件只发送到服务器用于识别；文本不写入应用数据库，草稿仅保存在当前标签页。',
    pageCount: '共 {count} 页',
    pagesSummary: '共 {count} 页，全部来自文字层',
    showPages: '逐页查看',
    hidePages: '收起',
    overLimitPage: '超出单次上限',
    lowPageConfidence: '置信度偏低，建议核对或重新识别',
    detailLabel: '技术详情',
    retryIn: '约 {seconds} 秒后可以重试。',
    continueImport: '继续导入',
    undoEdit: '撤销修正',
    editedNote: '已手动修正。重新识别会覆盖这些修改。',
    showAllLines: '显示全部 {count} 行',
    flowLabel: '简历导入',
    trySample: '手边没有文件？试试示例简历',
    sampleText: '文字版 PDF',
    sampleScan: '扫描版 PDF（走 OCR）',
    sampleNote: '两份示例均为虚构数据。',
    sampleLoading: '准备中…',
    sampleError: '示例简历加载失败，请重试。',
    stepsLabel: '导入进度',
    pageSkippedNote: '已跳过 {count} 页，这部分内容不会用于诊断。',
    legendLow: '识别把握较低的词',
    legendNumber: '数字与日期，请核对',
    duration: '用时 {seconds} 秒',
    uploadPercent: '正在上传，{percent}%',
    errors: {
      file_missing: '没有收到文件，请重新选择。',
      file_empty: '这个文件是空的。',
      file_too_large: '文件超过 10MB，请压缩后重试。',
      unsupported_type: '暂不支持这种格式，请上传 PDF、DOCX、JPG / PNG 图片或文本文件。',
      not_a_pdf: '这不是一份有效的 PDF，可能只是改了扩展名。',
      pdf_encrypted: '这份 PDF 有密码保护，请先解除密码再上传。',
      pdf_corrupted: '这份 PDF 似乎已损坏，无法读取。',
      pdf_no_pages: '这份 PDF 里没有页面。',
      page_out_of_range: '页码超出了文件范围。',
      ocr_disabled: '当前部署关闭了 OCR 识别。',
      ocr_language_unsupported: '不支持这种识别语言。',
      ocr_language_unavailable: 'OCR 语言数据暂时无法获取（下载超时或镜像不可用）。',
      ocr_engine_failed: 'OCR 引擎启动失败。',
      ocr_empty_page: '这一页没有识别到文字，可能是空白页，或图片太暗、太模糊。',
      ocr_busy: 'OCR 请求较多，请稍等片刻再试。',
      ocr_timeout: '这一页的 OCR 识别超时。',
      read_failed: '读取文件时出错。',
      network: '网络连接中断，请检查网络后重试。',
      timeout: '请求超时，请重试。',
      cancelled: '已取消导入。',
      http: '服务器返回了错误。',
    },
    suggestions: {
      file: '换一份文件，或直接粘贴简历文本。',
      ocr: '可以重试、切换识别语言，或直接粘贴文本。',
      paste: '也可以直接粘贴简历文本。',
      pdf: '重新导出 PDF，或直接粘贴简历文本。',
    },
    unknownError: '导入失败，请重试。',
  };
}

export function getImportCopy(locale: 'zh' | 'en'): ImportCopy {
  return locale === 'en' ? getEn() : getZh();
}

export function fill(template: string, values: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match
  );
}
