import assert from 'node:assert/strict';

import { planContrastStretch } from '@/shared/services/resume-import/image';
import {
  buildReviewMarks,
  collectNumericTokens,
  countReadableChars,
  findSectionHeading,
  mergeImportedPages,
  normalizeCjkRadicals,
  normalizeImportedText,
  normalizeOcrText,
  pageNeedsOcr,
  structureResumeText,
} from '@/shared/services/resume-import/text';

// --- readability of a text layer -------------------------------------------------

assert.equal(countReadableChars('张三 Product 12 @#'), 11);
assert.equal(pageNeedsOcr(''), true);
assert.equal(
  pageNeedsOcr('张三'),
  true,
  'a name alone is not a usable text layer'
);
assert.equal(pageNeedsOcr('###|||### $$$ @@@ %%% ...'), true);
assert.equal(
  pageNeedsOcr(
    '负责电商平台日常数据监控，使用 SQL 拉取订单、用户与流量数据，搭建 12 张核心指标看板。'
  ),
  false
);
assert.equal(
  pageNeedsOcr('Senior product manager, 6 years of growth experience.'),
  false
);

// --- page furniture ---------------------------------------------------------------

assert.equal(
  normalizeImportedText('第一行\n第 1 页 共 2 页\n第二行\nPage 2 of 2\n'),
  '第一行\n第二行'
);
assert.equal(
  normalizeImportedText('A\n- 2 -\nB\n1 / 2\nC\n12\nD'),
  'A\nB\nC\nD'
);
assert.equal(
  normalizeImportedText('获奖\n2020\n证书'),
  '获奖\n2020\n证书',
  'a four digit number on its own line may be a year'
);
assert.equal(normalizeImportedText('A\r\n\r\n\r\n\r\nB  \n'), 'A\n\nB');
assert.equal(normalizeCjkRadicals('虚构⼤学信息管理'), '虚构大学信息管理');
assert.equal(
  normalizeCjkRadicals('技能：SQL、Python（pandas）'),
  '技能：SQL、Python（pandas）',
  'full-width punctuation is kept'
);
assert.equal(normalizeImportedText('虚构⼤学：本科'), '虚构大学：本科');

// --- OCR text ----------------------------------------------------------------------

const ocr = normalizeOcrText(
  '林 知 遥\n自 我 评 价\n\n使 用 SQL 拉 取 订 单 ， 搭 建 12 张 看 板 。\nUsed SQL for reporting and 数据分析\n2022.07 - 至今 ”虚构科技 有限公司”数据分析师\n他说“这样做”更好'
);
assert.equal(
  ocr,
  '林知遥\n自我评价\n\n使用 SQL 拉取订单，搭建 12 张看板。\nUsed SQL for reporting and 数据分析\n2022.07 - 至今虚构科技有限公司数据分析师\n他说“这样做”更好'
);
assert.equal(
  normalizeOcrText('林知遥\n自我评价').split('\n').length,
  2,
  'line breaks between Han characters must survive'
);
assert.equal(
  normalizeOcrText('Used  SQL\nfor reporting'),
  'Used SQL\nfor reporting'
);
assert.equal(
  normalizeOcrText('2022.07 - 至今  虚构科技有限公司  数据分析师'),
  '2022.07 - 至今\u3000虚构科技有限公司\u3000数据分析师',
  'wide gaps keep fields apart'
);

// --- merging pages -----------------------------------------------------------------

assert.equal(
  mergeImportedPages([
    { page: 2, text: '第二页' },
    { page: 1, text: '第一页' },
    { page: 3, text: '   ' },
  ]),
  '第一页\n第二页'
);

// --- section detection -------------------------------------------------------------

assert.equal(findSectionHeading('教育背景'), '教育背景');
assert.equal(findSectionHeading('**工作经历**'), '**工作经历**');
assert.equal(findSectionHeading('一、项目经历'), '一、项目经历');
assert.equal(findSectionHeading('02 专业技能'), '02 专业技能');
assert.equal(findSectionHeading('Work Experience:'), 'Work Experience:');
assert.equal(findSectionHeading('EDUCATION'), 'EDUCATION');
assert.equal(findSectionHeading('教育背景 | 教育经历'), '教育背景 | 教育经历');
assert.equal(
  findSectionHeading('负责教育背景数据分析的工作内容描述文字比较长'),
  null
);
assert.equal(findSectionHeading('工作经历：负责需求分析，推动项目落地'), null);

const structure = structureResumeText(
  '林知遥\n求职意向：数据分析师 | 上海\n教育背景\n虚构大学 信息管理 本科\n工作经历\n虚构科技公司 数据分析师\n搭建 12 张看板\nSkills\nSQL, Python'
);
assert.equal(structure.nameCandidate, '林知遥');
assert.deepEqual(
  structure.sections.map((section) => [section.heading, section.lines.length]),
  [
    [null, 2],
    ['教育背景', 1],
    ['工作经历', 2],
    ['Skills', 1],
  ]
);
assert.equal(structure.lineCount, 9);
assert.equal(structure.charCount > 0, true);
assert.equal(structureResumeText('').lineCount, 0);

// --- review marks ------------------------------------------------------------------

assert.deepEqual(
  collectNumericTokens('GPA 3.6/4.0，提升 4.59%，2022.07 - 至今，共 3 个'),
  ['3.6', '4.0', '4.59%', '2022.07']
);
const marks = buildReviewMarks('GPA 3.6/14.0，提升 4.59%', [
  '4.59%',
  '已改掉',
  '4.59%',
]);
assert.deepEqual(marks, [
  { token: '4.59%', kind: 'low' },
  { token: '3.6', kind: 'number' },
  { token: '14.0', kind: 'number' },
]);
assert.deepEqual(buildReviewMarks('3.6/14.0', [], { markNumbers: false }), []);

// --- contrast stretch ---------------------------------------------------------------

const fill = (length: number, value: number) =>
  new Uint8Array(length).fill(value);
assert.equal(planContrastStretch(fill(1000, 250)), null, 'blank page');
const sparse = fill(1000, 250);
sparse.set([30, 35, 40, 28, 33, 36, 29, 31], 0);
assert.equal(
  planContrastStretch(sparse),
  null,
  'a mostly blank page with a little text'
);
const darkPhoto = fill(1000, 110);
darkPhoto.set(fill(120, 35), 0);
assert.equal(
  planContrastStretch(darkPhoto),
  null,
  'dark photo still has contrast'
);
const faint = fill(1000, 205);
faint.set(fill(300, 175), 0);
const stretch = planContrastStretch(faint);
assert.ok(stretch, 'faint text gets stretched');
// The black point stays at least 50 below the paper, so noise is amplified
// at most 5x; text 30 levels faint still ends up clearly darker.
assert.ok(
  Math.round(175 * stretch.slope + stretch.intercept) < 140,
  'text gets clearly darker'
);
assert.ok(
  stretch.slope <= 255 / 50 + 1e-9,
  'paper noise is never amplified more than 5x'
);
assert.ok(
  Math.round(205 * stretch.slope + stretch.intercept) === 255,
  'paper becomes white'
);
assert.equal(planContrastStretch(new Uint8Array(0)), null);

console.log('resume-import text tests passed');
