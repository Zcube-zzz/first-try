import { randomUUID } from 'node:crypto';

import { after } from 'next/server';

import { respData } from '@/shared/lib/resp';
import {
  readDeepDiagnosisJobMemory,
  writeDeepDiagnosisJobMemory,
} from '@/shared/services/resume/deep-diagnosis-memory-store';
import {
  hasTeleAiConfig,
  runDeepDiagnosis,
} from '@/shared/services/resume/model';
import type { ResumeRequestContext } from '@/shared/services/resume/types';

export const runtime = 'nodejs';
// Vercel Hobby (Fluid compute) allows up to 300s; the slow TeleAI
// deep diagnosis runs in after() within this budget.
export const maxDuration = 300;

// Async TeleAI deep diagnosis create/poll. Same contract as the
// Netlify Function version: POST -> {status:'pending',jobId},
// GET ?jobId= -> {status, note, diagnosis?}.
export async function POST(request: Request) {
  try {
    if (!hasTeleAiConfig()) {
      return respData({ status: 'unavailable', note: 'no-teleai-config' });
    }
    const input = (await request.json()) as ResumeRequestContext;
    if (!input?.resumeText?.trim() || input.resumeText.length > 60000) {
      return respData({ status: 'invalid' });
    }
    const jobId = randomUUID();
    const now = Date.now();
    writeDeepDiagnosisJobMemory(jobId, {
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });

    after(async () => {
      writeDeepDiagnosisJobMemory(jobId, {
        status: 'running',
        createdAt: now,
        updatedAt: Date.now(),
      });
      try {
        const diagnosis = await runDeepDiagnosis(input);
        writeDeepDiagnosisJobMemory(jobId, {
          status: 'done',
          createdAt: now,
          updatedAt: Date.now(),
          diagnosis,
          note: diagnosis.generationNote,
        });
      } catch (error) {
        console.warn(
          `[deep-diagnosis] job failed error=${error instanceof Error ? error.name : 'unknown'}`
        );
        writeDeepDiagnosisJobMemory(jobId, {
          status: 'failed',
          createdAt: now,
          updatedAt: Date.now(),
          note: 'background-error',
        });
      }
    });

    return respData({ status: 'pending', jobId });
  } catch (error) {
    console.warn(
      `[deep-diagnosis] endpoint failed error=${error instanceof Error ? error.name : 'unknown'}`
    );
    return respData({ status: 'failed', note: 'endpoint-error' });
  }
}

export async function GET(request: Request) {
  const jobId = new URL(request.url).searchParams.get('jobId') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) {
    return respData({ status: 'invalid' });
  }
  const job = readDeepDiagnosisJobMemory(jobId);
  if (!job) return respData({ status: 'not-found' });
  return respData({
    status: job.status,
    note: job.note,
    diagnosis: job.status === 'done' ? job.diagnosis : undefined,
  });
}
