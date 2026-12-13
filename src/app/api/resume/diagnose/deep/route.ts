import { randomUUID } from 'node:crypto';

import { z } from 'zod';

import { respData, respErr } from '@/shared/lib/resp';
import {
  readDeepDiagnosisJob,
  writeDeepDiagnosisJob,
} from '@/shared/services/resume/deep-diagnosis-store';
import { hasTeleAiConfig } from '@/shared/services/resume/model';

export const runtime = 'nodejs';

const requestSchema = z.object({
  resumeText: z.string().trim().min(1).max(60000),
  targetRole: z.string().trim().max(500).optional(),
  jdText: z.string().trim().max(20000).optional(),
  templateId: z.string().trim().optional(),
  styleId: z.string().trim().optional(),
  layoutTemplateId: z.string().trim().optional(),
  visualThemeId: z.string().trim().optional(),
  locale: z.enum(['zh', 'en']).optional(),
});

// Kick off the async TeleAI deep diagnosis. The actual model call runs
// in a Netlify Background Function; this route only registers the job
// and returns immediately so the sync result stays fast.
export async function POST(request: Request) {
  try {
    if (!hasTeleAiConfig()) {
      return respData({ status: 'unavailable', note: 'no-teleai-config' });
    }
    const input = requestSchema.parse(await request.json());
    const jobId = randomUUID();
    const now = Date.now();
    await writeDeepDiagnosisJob(jobId, {
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });

    const origin = new URL(request.url).origin;
    const invoke = await fetch(
      `${origin}/.netlify/functions/deep-diagnosis-background`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId, input }),
        signal: AbortSignal.timeout(10000),
      }
    );
    if (!invoke.ok && invoke.status !== 202) {
      await writeDeepDiagnosisJob(jobId, {
        status: 'failed',
        createdAt: now,
        updatedAt: Date.now(),
        note: `invoke-${invoke.status}`,
      });
      return respData({ status: 'failed', jobId });
    }
    return respData({ status: 'pending', jobId });
  } catch (error: any) {
    return respErr(error.message || 'Deep diagnosis failed to start');
  }
}

export async function GET(request: Request) {
  try {
    const jobId = new URL(request.url).searchParams.get('jobId') ?? '';
    if (!/^[0-9a-f-]{36}$/i.test(jobId)) {
      return respErr('Invalid jobId');
    }
    const job = await readDeepDiagnosisJob(jobId);
    if (!job) {
      return respData({ status: 'not-found' });
    }
    return respData({
      status: job.status,
      note: job.note,
      diagnosis: job.status === 'done' ? job.diagnosis : undefined,
    });
  } catch (error: any) {
    return respErr(error.message || 'Deep diagnosis status failed');
  }
}
