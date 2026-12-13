import assert from 'node:assert/strict';

import {
  buildDiagnosisMarkdown,
  buildDiagnosisShareText,
  buildOptimizeShareText,
  sanitizeFilename,
} from '../src/shared/blocks/resume/result-export';
import { computeLineDiff } from '../src/shared/blocks/resume/resume-history';
import type { ResumeDiagnosis } from '../src/shared/services/resume/types';

const sampleDiagnosis: ResumeDiagnosis = {
  score: 78,
  level: 'medium',
  summary: '整体结构清晰，但缺少量化业务成果。',
  fitConclusion: {
    currentDirection: '前端开发',
    targetNeeds: '高级前端工程师',
    mainGap: '缺少量化成果',
  },
  issueDetails: [],
  keywordGapDetails: [],
  keywordMatches: ['React', 'TypeScript'],
  keywordGaps: ['性能优化', '自动化测试'],
  strengths: ['熟悉 React 与 TypeScript', '具备完整项目交付经验'],
  issues: ['项目描述偏职责罗列'],
  suggestions: ['在核心项目补充首屏耗时或转化率提升数据'],
  sectionScores: {
    keywords: 75,
    experience: 80,
    ats: 78,
    readability: 80,
  },
};

// 1. Filename sanitization
assert.equal(sanitizeFilename('前端/工程师:2026'), '前端工程师2026');
assert.equal(sanitizeFilename('   ', 'fallback'), 'fallback');

// 2. Diagnosis Markdown export
const mdZh = buildDiagnosisMarkdown(sampleDiagnosis, '高级前端工程师', 'zh');
assert.match(mdZh, /# 简历诊断报告 · 高级前端工程师/);
assert.match(mdZh, /78 \/ 100/);
assert.match(mdZh, /性能优化、自动化测试/);
assert.match(mdZh, /首屏耗时或转化率提升数据/);

const mdEn = buildDiagnosisMarkdown(sampleDiagnosis, 'Frontend Engineer', 'en');
assert.match(mdEn, /# Resume Diagnosis Report · Frontend Engineer/);
assert.match(mdEn, /78 \/ 100/);

// 3. Privacy-safe share text
const shareZh = buildDiagnosisShareText(sampleDiagnosis, '高级前端工程师', 'zh');
assert.match(shareZh, /78\/100/);
assert.match(shareZh, /https:\/\/resume\.beauty/);
assert.doesNotMatch(shareZh, /React/); // does not leak resume content

const optShareEn = buildOptimizeShareText('Frontend Engineer', 'en');
assert.match(optShareEn, /Frontend Engineer/);
assert.match(optShareEn, /https:\/\/resume\.beauty/);

// 4. Before/After line diff
const before = [
  '林致远',
  '负责公司官网开发',
  '使用 React 和 TypeScript',
].join('\n');

const after = [
  '林致远',
  '主导公司官网重构，首屏加载耗时降低 42%',
  '使用 React 和 TypeScript',
  '搭建 CI 自动化测试流水线',
].join('\n');

const diff = computeLineDiff(before, after);
assert.deepEqual(diff, [
  { kind: 'same', text: '林致远' },
  { kind: 'removed', text: '负责公司官网开发' },
  { kind: 'added', text: '主导公司官网重构，首屏加载耗时降低 42%' },
  { kind: 'same', text: '使用 React 和 TypeScript' },
  { kind: 'added', text: '搭建 CI 自动化测试流水线' },
]);

console.log('PASS: result-export and resume-history unit tests (4/4)');
