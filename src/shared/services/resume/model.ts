import { randomUUID } from 'node:crypto';

import { normalizeResumeSlots } from './draft';
import { createResumeEditor } from './editor';
import { parseModelJson } from './json';
import {
  isPartialResumeRewrite,
  resumeOptimizationModelSchema,
  resumeOptimizationResponseFormat,
  type ResumeOptimizationModelOutput,
} from './model-schema';
import { buildDiagnosisPrompt, buildOptimizationPrompt } from './prompts';
import { createDeterministicDiagnosis } from './scoring';
import { getResumeTemplate } from './templates';
import {
  ResumeDiagnosis,
  ResumeOptimizationResult,
  ResumeRequestContext,
} from './types';
import { getResumeLayoutTemplate } from './visual-templates';

interface ResumeModelConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
}

interface ChatCompletionResponse {
  choices?: Array<{
    finish_reason?: string;
    message?: {
      content?: string;
      reasoning_content?: string;
    };
  }>;
}

function getResumeModelConfig(): ResumeModelConfig | null {
  const apiKey = process.env.EVOLINK_API_KEY || process.env.OPENROUTER_API_KEY;

  if (!apiKey) {
    return null;
  }

  return {
    apiKey,
    baseUrl:
      process.env.EVOLINK_BASE_URL ||
      process.env.OPENROUTER_BASE_URL ||
      'https://openrouter.ai/api/v1',
    model: normalizeModelName(
      process.env.EVOLINK_FREE_MODEL ||
        process.env.RESUMEFIT_FREE_MODEL ||
        'openai/gpt-4o-mini'
    ),
  };
}

// TeleAI model ids are case-sensitive (e.g. Xing4.1-Preview); env vars
// are often set lowercase, which the upstream rejects/hangs on.
function normalizeModelName(model: string) {
  const known: Record<string, string> = {
    'xing4.1-preview': 'Xing4.1-Preview',
    'xing4.0-29b-a4b': 'Xing4.0-29B-A4B',
    'xing4.0-29b-intent': 'Xing4.0-29B-Intent',
  };
  return known[model.toLowerCase()] ?? model;
}

// TeleAI (China Telecom) free quota: huge but slow, so it runs in a
// Netlify Background Function as the deep diagnosis, while the sync
// path uses a fast model. Credentials live in separate env vars so
// switching the sync provider never clobbers them.
function getTeleAiModelConfig(): ResumeModelConfig | null {
  const apiKey = process.env.TELEAI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return {
    apiKey,
    baseUrl: process.env.TELEAI_BASE_URL || 'https://api-maas.teleai.com.cn/v1',
    model: normalizeModelName(process.env.TELEAI_MODEL || 'Xing4.1-Preview'),
  };
}

export function hasTeleAiConfig() {
  return Boolean(process.env.TELEAI_API_KEY);
}

function chatCompletionsUrl(baseUrl: string) {
  const url = new URL(baseUrl);
  const prefix = url.pathname.replace(/\/+$/, '') || '/v1';
  url.pathname = `${prefix}/chat/completions`;
  return url.toString();
}

async function callResumeModel(
  prompt: string,
  responseFormat?: ReturnType<typeof resumeOptimizationResponseFormat>,
  options?: {
    task?: 'diagnosis' | 'optimization';
    maxTokens?: number;
    config?: ResumeModelConfig | null;
    timeoutMs?: number;
  }
) {
  const config = options?.config ?? getResumeModelConfig();
  if (!config) {
    return null;
  }

  // Netlify synchronous functions are killed at ~30s. Keep the upstream
  // budget well inside that so callers can return the deterministic
  // fallback instead of a platform 500.
  const timeoutMs =
    options?.timeoutMs ??
    Math.min(
      24000,
      Math.max(
        5000,
        Number(process.env.RESUMEFIT_MODEL_TIMEOUT_MS) || 23000
      )
    );
  const startedAt = Date.now();
  const task = options?.task ?? 'diagnosis';
  const isTeleAi = config.baseUrl.includes('teleai.com.cn');

  const attempt = async (disableThinking: boolean) => {
    const remaining = timeoutMs - (Date.now() - startedAt);
    if (remaining <= 1000) {
      throw new Error('Resume model deadline exceeded');
    }
    return fetch(chatCompletionsUrl(config.baseUrl), {
      signal: AbortSignal.timeout(remaining),
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: config.model,
        messages: [
          {
            role: 'user',
            content: prompt,
          },
        ],
        temperature: 0.2,
        max_tokens: options?.maxTokens ?? 1000,
        ...(disableThinking ? { enable_thinking: false } : {}),
        ...(responseFormat ? { response_format: responseFormat } : {}),
      }),
    });
  };

  try {
    let response = await attempt(isTeleAi);
    if (!response.ok && isTeleAi && response.status === 400) {
      // Provider may reject enable_thinking; retry once without it.
      console.warn(
        `[resume-model] task=${task} model=${config.model} status=400 retrying without enable_thinking elapsed=${Date.now() - startedAt}ms`
      );
      response = await attempt(false);
    }

    console.info(
      `[resume-model] task=${task} model=${config.model} status=${response.status} elapsed=${Date.now() - startedAt}ms`
    );

    if (!response.ok) {
      throw new Error(`Resume model request failed: ${response.status}`);
    }

    const payload = (await response.json()) as ChatCompletionResponse;
    const choice = payload.choices?.[0];
    const content = choice?.message?.content;
    console.info(
      `[resume-model] task=${task} finish=${choice?.finish_reason ?? 'unknown'} contentChars=${content?.length ?? 0} reasoningChars=${choice?.message?.reasoning_content?.length ?? 0} elapsed=${Date.now() - startedAt}ms`
    );
    if (!content) {
      throw new Error(
        `Resume model returned empty content finish=${choice?.finish_reason ?? 'unknown'}`
      );
    }
    if (choice?.finish_reason === 'length') {
      throw new Error(
        `Resume model truncated finish=length chars=${content.length}`
      );
    }

    return content;
  } catch (error) {
    console.warn(
      `[resume-model] task=${task} model=${config.model} failed elapsed=${Date.now() - startedAt}ms error=${error instanceof Error ? error.name : 'unknown'}`
    );
    throw error;
  }
}

function fallbackOptimization(
  input: ResumeRequestContext
): ResumeOptimizationResult {
  const diagnosis = createDeterministicDiagnosis(input);
  const template = getResumeTemplate(input.templateId);
  const layout = getResumeLayoutTemplate(input.layoutTemplateId);
  const rewrittenText = input.resumeText.trim();

  return {
    generationStatus: 'fallback',
    paragraphs:
      input.paragraphs ??
      createResumeEditor(rewrittenText).paragraphs.map(({ id, text }) => ({
        id,
        text,
      })),
    slots: input.slots ?? [],
    title: isPartialResumeRewrite(input)
      ? input.draftTitle!
      : `${template.title} · ${layout.title}优化版简历`,
    summary:
      '本次未能生成可靠改写，已保留原文。你可以重试，或补充可核验的职责、具体动作和结果后再精修。',
    rewrittenResume: rewrittenText,
    changes: [],
    confirmationItems: [
      {
        category: 'scope',
        item: '请补充你在项目中的实际职责、具体动作和可核验结果',
        reason:
          '本次未生成可核验改写，请检查原文的职责、动作和结果；未经本人核实，不能把“负责 / 协助”改成“主导”或推测业绩数字',
      },
    ],
    changeNotes: [],
    factsToConfirm: ['请补充项目中的实际职责、具体动作和可核验结果。'],
    diagnosis,
  };
}

function normalizeOptimization(
  value: ResumeOptimizationModelOutput,
  input: ResumeRequestContext
): ResumeOptimizationResult {
  const fallback = fallbackOptimization(input);
  if (
    new Set(value.paragraphs.map((p) => p.id)).size !== input.paragraphs!.length
  )
    throw new Error('Invalid paragraph mapping');
  const returned = new Map(value.paragraphs.map((p) => [p.id, p.text]));
  const protectedParagraphs: string[] = [];
  let paragraphs = input.paragraphs!.map((p) => {
    const text = returned.get(p.id);
    if (!text?.trim()) throw new Error('Missing paragraph');
    // A missing qualifier cannot safely be reattached to a guessed action.
    // Keep the source paragraph instead, including when another qualifier survives.
    const plainText = text.replace(/\{\{[^{}]+\}\}|【待填写[：:][^】]+】/g, '');
    const qualifiers = ['参与', '协助', '配合', '支持', '跟随'];
    const count = (source: string, word: string) =>
      source.split(word).length - 1;
    if (
      qualifiers.some((word) => count(p.text, word) > count(plainText, word)) ||
      (qualifiers.some((word) => p.text.includes(word)) &&
        ['主导', '独立负责', '牵头', '统筹', '全面负责'].some(
          (word) => plainText.includes(word) && !p.text.includes(word)
        ))
    ) {
      protectedParagraphs.push(p.id);
      return { ...p };
    }
    return { id: p.id, text };
  });
  const normalized = normalizeResumeSlots(
    paragraphs.map((paragraph) => paragraph.text),
    [
      ...(input.slots ?? []),
      ...(Array.isArray(value.slots) ? value.slots : []),
    ],
    input.resumeText,
    `slot_${randomUUID().replaceAll('-', '').slice(0, 12)}`
  );
  paragraphs = paragraphs.map((paragraph, index) => ({
    ...paragraph,
    text: normalized.texts[index],
  }));
  const rewrittenResume = paragraphs
    .map((paragraph) => paragraph.text)
    .join('\n');
  const confirmationItems = Array.isArray(value.confirmationItems)
    ? [...value.confirmationItems]
    : [...fallback.confirmationItems];
  const factsToConfirm = confirmationItems.map(
    (item) => `${item.item}：${item.reason}`
  );

  for (const slot of normalized.slots) {
    const field = slot.label;
    if (
      !confirmationItems.some(
        (item) => item.category === 'metric' && item.item.includes(field)
      )
    ) {
      confirmationItems.push({
        category: 'metric',
        item: `请填写：${field}`,
        reason:
          '该字段尚未填写；请由本人核对统计周期、口径和单位后补入真实数据，无法核实时删除对应量化表达。',
      });
    }
    if (!factsToConfirm.some((item) => item.includes(field))) {
      factsToConfirm.push(`请填写真实数据：${field}`);
    }
  }

  return {
    ...fallback,
    ...value,
    generationStatus: 'success',
    paragraphs,
    slots: normalized.slots,
    title: isPartialResumeRewrite(input)
      ? input.draftTitle!
      : 'title' in value && typeof value.title === 'string'
        ? value.title
        : fallback.title,
    summary: value.summary || fallback.summary,
    rewrittenResume,
    changes: value.changes.filter(
      (change) =>
        !input.paragraphs!.some(
          (p) =>
            protectedParagraphs.includes(p.id) &&
            (p.text.includes(change.original) ||
              returned.get(p.id)!.includes(change.revised))
        )
    ),
    confirmationItems,
    changeNotes: [
      ...value.changeNotes,
      ...protectedParagraphs.map(
        (id) =>
          `职责边界保护：${id} 的改写遗漏限定词或新增主导职责，已保留该段原文。`
      ),
    ],
    factsToConfirm,
    diagnosis: fallback.diagnosis,
  };
}

function normalizeDiagnosis(
  value: Partial<ResumeDiagnosis>,
  input: ResumeRequestContext
): ResumeDiagnosis {
  const fallback = createDeterministicDiagnosis(input);

  return {
    ...fallback,
    ...value,
    fitConclusion: value.fitConclusion ?? fallback.fitConclusion,
    issueDetails: Array.isArray(value.issueDetails)
      ? value.issueDetails
      : fallback.issueDetails,
    keywordGapDetails: Array.isArray(value.keywordGapDetails)
      ? value.keywordGapDetails
      : fallback.keywordGapDetails,
    keywordMatches: Array.isArray(value.keywordMatches)
      ? value.keywordMatches
      : fallback.keywordMatches,
    keywordGaps: Array.isArray(value.keywordGaps)
      ? value.keywordGaps
      : fallback.keywordGaps,
    strengths: Array.isArray(value.strengths)
      ? value.strengths
      : fallback.strengths,
    issues: Array.isArray(value.issues) ? value.issues : fallback.issues,
    suggestions: Array.isArray(value.suggestions)
      ? value.suggestions
      : fallback.suggestions,
    sectionScores: value.sectionScores ?? fallback.sectionScores,
  };
}

export async function runResumeDiagnosis(
  input: ResumeRequestContext
): Promise<ResumeDiagnosis> {
  const startedAt = Date.now();
  try {
    const content = await callResumeModel(
      buildDiagnosisPrompt(input) +
        '\n重要：覆盖上面的 JSON schema，只返回这些字段：score, level, summary, issueDetails（最多2条，每字段≤40字）, keywordMatches, keywordGaps, strengths（≤2条）, suggestions（≤2条）, sectionScores。不要返回 fitConclusion、keywordGapDetails、issues。总输出控制在 500 token 以内。',
      undefined,
      { task: 'diagnosis', maxTokens: 750 }
    );

    if (!content) {
      return {
        ...createDeterministicDiagnosis(input),
        generationStatus: 'fallback',
        generationNote: 'no-model-config',
      } as ResumeDiagnosis;
    }

    return {
      ...normalizeDiagnosis(
        parseModelJson<Partial<ResumeDiagnosis>>(content),
        input
      ),
      generationStatus: 'success',
      generationNote: `model-ok-${Date.now() - startedAt}ms`,
    } as ResumeDiagnosis;
  } catch (error) {
    const name = error instanceof Error ? error.name : 'unknown';
    const message = error instanceof Error ? error.message : '';
    const reason = /timeout|abort/i.test(`${name} ${message}`)
      ? 'timeout'
      : /failed: (\d+)/.test(message)
        ? `http-${message.match(/failed: (\d+)/)?.[1]}`
        : /truncated/i.test(message)
          ? `truncated-${message.match(/chars=(\d+)/)?.[1] ?? '?'}`
          : /empty/i.test(message)
            ? `empty-${message.match(/finish=(\S+)/)?.[1] ?? '?'}`
            : 'parse-or-other';
    return {
      ...createDeterministicDiagnosis(input),
      generationStatus: 'fallback',
      generationNote: `${reason}-${Date.now() - startedAt}ms`,
    } as ResumeDiagnosis;
  }
}

// Deep diagnosis on TeleAI free quota. Runs inside a Netlify
// Background Function (15-min limit), so it can afford the full
// prompt and a generous output budget that the sync path cannot.
export async function runDeepDiagnosis(
  input: ResumeRequestContext
): Promise<ResumeDiagnosis> {
  const startedAt = Date.now();
  const config = getTeleAiModelConfig();
  if (!config) {
    return {
      ...createDeterministicDiagnosis(input),
      generationStatus: 'fallback',
      generationNote: 'deep-no-teleai-config',
    } as ResumeDiagnosis;
  }
  try {
    const content = await callResumeModel(buildDiagnosisPrompt(input), undefined, {
      task: 'diagnosis',
      maxTokens: 2000,
      config,
      // Vercel Hobby functions cap at 300s; keep headroom there.
      timeoutMs: Math.min(
        process.env.VERCEL ? 260 * 1000 : 12 * 60 * 1000,
        Math.max(60000, Number(process.env.TELEAI_TIMEOUT_MS) || 10 * 60 * 1000)
      ),
    });
    if (!content) {
      throw new Error('Resume model returned empty content');
    }
    return {
      ...normalizeDiagnosis(
        parseModelJson<Partial<ResumeDiagnosis>>(content),
        input
      ),
      generationStatus: 'success',
      generationNote: `deep-teleai-ok-${Date.now() - startedAt}ms`,
    } as ResumeDiagnosis;
  } catch (error) {
    const name = error instanceof Error ? error.name : 'unknown';
    const message = error instanceof Error ? error.message : '';
    console.warn(
      `[deep-diagnosis] failed elapsed=${Date.now() - startedAt}ms error=${name}`
    );
    return {
      ...createDeterministicDiagnosis(input),
      generationStatus: 'fallback',
      generationNote: `deep-failed-${Date.now() - startedAt}ms`,
    } as ResumeDiagnosis;
  }
}

export async function runResumeOptimization(
  input: ResumeRequestContext
): Promise<ResumeOptimizationResult> {
  if (isPartialResumeRewrite(input) && !input.draftTitle?.trim())
    throw new Error('Original draft title is required for partial rewriting');
  const prepared = {
    ...input,
    paragraphs:
      input.paragraphs ??
      createResumeEditor(input.resumeText).paragraphs.map(({ id, text }) => ({
        id,
        text,
      })),
  };
  if (!prepared.paragraphs.length) return fallbackOptimization(prepared);
  try {
    const content = await callResumeModel(
      buildOptimizationPrompt(prepared),
      resumeOptimizationResponseFormat(prepared),
      { task: 'optimization', maxTokens: 2500 }
    );
    if (!content) return fallbackOptimization(prepared);
    const value = resumeOptimizationModelSchema(prepared).parse(
      parseModelJson(content)
    );
    return normalizeOptimization(value, prepared);
  } catch {
    return fallbackOptimization(prepared);
  }
}
