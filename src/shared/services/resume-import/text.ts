/**
 * Pure text helpers shared by the server (PDF inspection, OCR) and the browser
 * (import progress, review). Keep this file free of Node and React imports.
 */

import { RESUME_IMPORT_MAX_PDF_PAGES } from './types';

const readablePattern = /[\p{Script=Han}\p{Script=Latin}0-9]/gu;
const cjk = '\\u3400-\\u9fff\\uf900-\\ufaff';
const cjkPunctuation = '，。；：、！？）】》」』’”';
const cjkOpenPunctuation = '（【《「『‘“';
// Only spaces and tabs: a newline between two Han characters is a line break.
const spaceBetweenCjk = new RegExp(`([${cjk}])[ \\t]+([${cjk}])`, 'g');
const spaceBeforeCjkPunctuation = new RegExp(
  `([${cjk}])[ \\t]+([${cjkPunctuation}])`,
  'g'
);
const spaceAfterCjkOpenPunctuation = new RegExp(
  `([${cjkOpenPunctuation}])[ \\t]+([${cjk}])`,
  'g'
);

/** Letters and digits only: a text layer made of symbols is not readable. */
export function countReadableChars(text: string) {
  return (text.match(readablePattern) ?? []).length;
}

export function countSolidChars(text: string) {
  return Array.from(text.replace(/\s+/g, '')).length;
}

/** A page needs OCR when its text layer is missing, tiny, or mostly noise. */
export function pageNeedsOcr(text: string) {
  const readable = countReadableChars(text);
  if (readable < 30) return true;
  const solid = countSolidChars(text);
  return solid > 60 && readable / solid < 0.35;
}

const pageFurniturePatterns = [
  /^\s*[-–—~]*\s*\d{1,3}\s*(?:[/\\|]\s*\d{1,3})?\s*[-–—~]*\s*$/,
  /^\s*第\s*\d+\s*页(?:\s*[,，/]?\s*共\s*\d+\s*页)?\s*$/,
  /^\s*page\s+\d{1,3}(?:\s*of\s*\d{1,3})?\s*$/i,
  /^\s*--\s*\d{1,3}\s+of\s+\d{1,3}\s*--\s*$/i,
];

/** Drop page numbers and "Page 1 of 2" footers that add noise to a resume. */
export function stripPageFurniture(text: string) {
  return text
    .split('\n')
    .filter(
      (line) => !pageFurniturePatterns.some((pattern) => pattern.test(line))
    )
    .join('\n');
}

/**
 * Without an exact ToUnicode map, pdf.js names some Han glyphs after their
 * look-alike radical: 大 (U+5927) comes back as ⼤ (U+2F24), 页 as ⻚ (U+2EDA).
 * Identical to the eye, different to every keyword match downstream. NFKC
 * covers the Kangxi radicals; the supplement forms below are the ones it
 * leaves alone, each mapped to the only ideograph that shares its glyph
 * (derived from Noto Sans CJK). Applying this just to the radical blocks keeps
 * the author's full-width punctuation untouched.
 */
const RADICAL_SUPPLEMENT_PAIRS =
  '⺂乛⺃乚⺅亻⺉刂⺋㔾⺏尣⺐尢⺒巳⺓幺⺔彑⺕彐⺖忄⺘扌⺙攵⺛旡⺞歺⺠民⺡氵⺣灬⺤爫⺦丬⺨犭⺭礻⺯糹⺰纟⺱罓⺳㓁⺹耂⺺肀⺾艹⻂衤⻅见⻆角⻈讠⻉贝⻋车⻌辶⻐钅⻑長⻒镸⻓长⻔门⻖阝⻘青⻙韦⻚页⻛风⻜飞⻝食⻟飠⻠饣⻢马⻣骨⻤鬼⻥鱼⻦鸟⻧卤⻨麦⻩黄⻪黾⻫斉⻬齐⻮齿⻯竜⻰龙⻱龜⻲亀';
const radicalSupplement = new Map<string, string>();
for (let index = 0; index < RADICAL_SUPPLEMENT_PAIRS.length; index += 2) {
  radicalSupplement.set(
    RADICAL_SUPPLEMENT_PAIRS[index],
    RADICAL_SUPPLEMENT_PAIRS[index + 1]
  );
}

export function normalizeCjkRadicals(text: string) {
  if (!/[\u2e80-\u2fdf]/.test(text)) return text;
  return Array.from(text, (char) => {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x2e80 || code > 0x2fdf) return char;
    return radicalSupplement.get(char) ?? char.normalize('NFKC');
  }).join('');
}

export function normalizeLineBreaks(text: string) {
  return normalizeCjkRadicals(text)
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function normalizeImportedText(text: string) {
  return normalizeLineBreaks(stripPageFurniture(text));
}

const dateRangeStart = /^\s*\d{4}\s*[./年-]\s*\d{1,2}\s*[–\-—~至]/;

/**
 * Tesseract often invents quotation marks around the school or company name
 * in a dated heading ("2022.07 – 至今 ”虚构公司”产品经理"). Inside a line that
 * starts with a date range those quotes are never meaningful, so drop them.
 */
function cleanOcrQuotes(text: string) {
  return text
    .split('\n')
    .map((line) =>
      dateRangeStart.test(line) ? line.replace(/[“”"']/g, '') : line
    )
    .join('\n');
}

/** Tesseract separates Han characters with spaces; put Chinese back together. */
export function normalizeOcrText(text: string) {
  let normalized = cleanOcrQuotes(text)
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) =>
      line
        // A wide gap between Han words separates fields (company, title).
        // Keep it as one ideographic space instead of gluing the words.
        .replace(
          new RegExp(`([${cjk}])[ \\t]{2,}([${cjk}])`, 'g'),
          '$1\u3000$2'
        )
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/[ \t]+$/g, '')
    )
    .join('\n')
    .replace(spaceBeforeCjkPunctuation, '$1$2')
    .replace(spaceAfterCjkOpenPunctuation, '$1$2')
    .replace(new RegExp(`([${cjkPunctuation}])[ \\t]+([${cjk}])`, 'g'), '$1$2');

  let previous = '';
  while (previous !== normalized) {
    previous = normalized;
    normalized = normalized.replace(spaceBetweenCjk, '$1$2');
  }

  return normalizeLineBreaks(normalized);
}

export function mergeImportedPages(
  pages: Array<{ page: number; text: string }>
) {
  return [...pages]
    .sort((a, b) => a.page - b.page)
    .map((page) => page.text.trim())
    .filter(Boolean)
    .join('\n');
}

const zhHeadings = [
  '基本信息',
  '个人信息',
  '个人资料',
  '求职意向',
  '求职意向及职业目标',
  '教育背景',
  '教育经历',
  '教育信息',
  '学历信息',
  '工作经历',
  '工作经验',
  '实习经历',
  '实习经验',
  '项目经历',
  '项目经验',
  '项目经验与成果',
  '校园经历',
  '校园经验',
  '实践经历',
  '志愿者经历',
  '志愿活动',
  '专业技能',
  '技能特长',
  '技能',
  '核心能力',
  '核心竞争力',
  '证书与奖项',
  '证书奖项',
  '荣誉奖项',
  '获奖经历',
  '所获奖项',
  '自我评价',
  '个人总结',
  '个人优势',
  '培训经历',
  '语言能力',
  '兴趣爱好',
  '兴趣爱好与特长',
];

const enHeadings = [
  'profile',
  'summary',
  'professional summary',
  'personal summary',
  'about',
  'objective',
  'career objective',
  'education',
  'educational background',
  'academic background',
  'experience',
  'work experience',
  'professional experience',
  'employment history',
  'internship experience',
  'internships',
  'projects',
  'project experience',
  'personal projects',
  'skills',
  'technical skills',
  'core skills',
  'core competencies',
  'key skills',
  'certifications',
  'certificates',
  'awards',
  'honors',
  'honors and awards',
  'publications',
  'languages',
  'language skills',
  'volunteer experience',
  'activities',
  'extracurricular activities',
  'interests',
  'hobbies',
  'training',
  'contact',
  'contact information',
  'personal information',
];

const headingSet = new Set([
  ...zhHeadings,
  ...enHeadings.map((h) => h.toLowerCase()),
]);

function headingKey(line: string) {
  return line
    .trim()
    .replace(
      /^[（(【\[]?\s*(?:\d{1,2}|[一二三四五六七八九十]+)\s*[)）】\].、:：]?\s*/,
      ''
    )
    .replace(/^[★●◆■▪|｜#*~>\-–—\s]+/, '')
    .replace(/[\s:：★●◆■▪|｜#*~]+$/, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/** Returns the heading as written, or null when the line is body text. */
export function findSectionHeading(line: string): string | null {
  const trimmed = line.trim();
  if (!trimmed || Array.from(trimmed).length > 40) return null;
  const key = headingKey(trimmed);
  if (headingSet.has(key)) return trimmed;
  // "教育背景 | 教育经历" or "工作经历（实习）" style variants.
  const [first, ...rest] = key.split(/[|｜/]/);
  return rest.length <= 1 && headingSet.has(first.trim()) ? trimmed : null;
}

export interface ResumeStructureSection {
  heading: string | null;
  lines: string[];
}

export interface ResumeStructure {
  /** The first section (name and contact) has a null heading. */
  sections: ResumeStructureSection[];
  lineCount: number;
  charCount: number;
  /** Best guess for the candidate's name: the first short line. */
  nameCandidate: string | null;
  headings: string[];
}

function isNameLike(line: string) {
  const trimmed = line.trim();
  const length = Array.from(trimmed).length;
  if (!trimmed || length > 24 || /\d/.test(trimmed)) return false;
  if (/[@:：|｜]/.test(trimmed)) return false;
  return !findSectionHeading(trimmed);
}

/** Splits resume text into sections so the review screen can show an outline. */
export function structureResumeText(text: string): ResumeStructure {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const sections: ResumeStructureSection[] = [{ heading: null, lines: [] }];
  const headings: string[] = [];

  for (const line of lines) {
    const heading = findSectionHeading(line);
    if (heading) {
      headings.push(heading);
      sections.push({ heading, lines: [] });
    } else {
      sections[sections.length - 1].lines.push(line);
    }
  }

  const compact = sections.filter((section) => section.lines.length > 0);
  return {
    sections: compact.length ? compact : [{ heading: null, lines: [] }],
    lineCount: lines.length,
    charCount: countSolidChars(lines.join('\n')),
    nameCandidate: lines.length && isNameLike(lines[0]) ? lines[0] : null,
    headings,
  };
}

const numberPattern = /[+\-−]?\d+(?:[.,]\d+)*(?:\s*[%％])?/g;

/** Numbers, dates and percentages: the tokens where an OCR slip matters most. */
export function collectNumericTokens(text: string) {
  const tokens = new Set<string>();
  for (const match of text.matchAll(numberPattern)) {
    const token = match[0].replace(/\s+(?=[%％])/g, '').replace(/^[+]+/, '');
    if (Array.from(token).length >= 2) tokens.add(token);
    if (tokens.size >= 300) break;
  }
  return [...tokens];
}

export type ResumeReviewMarkKind = 'low' | 'number';

export interface ResumeReviewMark {
  token: string;
  kind: ResumeReviewMarkKind;
}

/**
 * Tokens to underline in the review screen. Low-confidence words come from the
 * OCR engine; numbers are always worth a second look when the source is a scan.
 */
export function buildReviewMarks(
  text: string,
  lowConfidence: string[],
  options: { markNumbers?: boolean } = {}
) {
  const marks: ResumeReviewMark[] = [];
  const seen = new Set<string>();
  for (const token of lowConfidence) {
    const cleaned = token.trim();
    if (!cleaned || seen.has(cleaned) || Array.from(cleaned).length > 40)
      continue;
    if (!text.includes(cleaned)) continue;
    seen.add(cleaned);
    marks.push({ token: cleaned, kind: 'low' });
  }
  if (options.markNumbers !== false) {
    for (const token of collectNumericTokens(text)) {
      if (seen.has(token) || !text.includes(token)) continue;
      seen.add(token);
      marks.push({ token, kind: 'number' });
    }
  }
  return marks.slice(0, 400);
}

export function readableRatio(text: string) {
  const solid = countSolidChars(text);
  return solid ? countReadableChars(text) / solid : 0;
}

export function clampPdfPageCount(total: number) {
  return Math.max(0, Math.min(total, RESUME_IMPORT_MAX_PDF_PAGES));
}
