import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';

import { after } from 'next/server';

import {
  clientIp,
  releaseDeepDiagnosisSlot,
  tryAcquireDeepDiagnosisSlot,
} from '@/shared/services/resume/deep-diagnosis-rate-limit';
import {
  readDeepDiagnosisJobShared,
  writeDeepDiagnosisJobShared,
} from '@/shared/services/resume/deep-diagnosis-shared-store';
import {
  hasTeleAiConfig,
  runDeepDiagnosis,
} from '@/shared/services/resume/model';
import type { ResumeRequestContext } from '@/shared/services/resume/types';

export const runtime = 'nodejs';
// Vercel Hobby (Fluid compute) allows up to 300s; the slow TeleAI
// deep diagnosis runs in after() within this budget.
export const maxDuration = 300;

// Async TeleAI deep diagnosis create/poll.
// POST -> {status:'pending', jobId, jobToken}
// GET ?jobId= with header x-deep-job-token -> {status, note, diagnosis?}
// Job state lives in Vercel Blob when BLOB_READ_WRITE_TOKEN is set
// (cross-instance), else process memory. Creation is rate limited
// per IP with a concurrency cap; polling requires the client token
// issued at creation, so a leaked jobId alone cannot read results.
const NO_STORE = { 'Cache-Control': 'no-store' };

function json(data: unknown, status = 200) {
  return Response.json(
    {
      code: status === 200 ? 0 : -1,
      message: status === 200 ? 'ok' : 'error',
      data,
    },
    { status, headers: NO_STORE }
  );
}

function hashToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export async function POST(request: Request) {
  try {
    if (!hasTeleAiConfig()) {
      return json({ status: 'unavailable', note: 'no-teleai-config' });
    }
    const input = (await request.json()) as ResumeRequestContext;
    if (!input?.resumeText?.trim() || input.resumeText.length > 60000) {
      return json({ status: 'invalid' });
    }
    const rejected = tryAcquireDeepDiagnosisSlot(clientIp(request));
    if (rejected) {
      return json({ status: 'rate-limited', note: rejected }, 429);
    }
    const jobId = randomUUID();
    const jobToken = randomBytes(32).toString('hex');
    const clientTokenHash = hashToken(jobToken);
    const now = Date.now();
    await writeDeepDiagnosisJobShared(jobId, {
      status: 'pending',
      createdAt: now,
      updatedAt: now,
      clientTokenHash,
    });

    after(async () => {
      try {
        await writeDeepDiagnosisJobShared(jobId, {
          status: 'running',
          createdAt: now,
          updatedAt: Date.now(),
          clientTokenHash,
        });
        const diagnosis = await runDeepDiagnosis(input);
        await writeDeepDiagnosisJobShared(jobId, {
          status: 'done',
          createdAt: now,
          updatedAt: Date.now(),
          diagnosis,
          note: diagnosis.generationNote,
          clientTokenHash,
        });
      } catch (error) {
        console.warn(
          `[deep-diagnosis] job failed error=${error instanceof Error ? error.name : 'unknown'}`
        );
        await writeDeepDiagnosisJobShared(jobId, {
          status: 'failed',
          createdAt: now,
          updatedAt: Date.now(),
          note: 'background-error',
          clientTokenHash,
        }).catch(() => undefined);
      } finally {
        releaseDeepDiagnosisSlot();
      }
    });

    return json({ status: 'pending', jobId, jobToken });
  } catch (error) {
    console.warn(
      `[deep-diagnosis] endpoint failed error=${error instanceof Error ? error.name : 'unknown'}`
    );
    return json({ status: 'failed', note: 'endpoint-error' });
  }
}

export async function GET(request: Request) {
  const jobId = new URL(request.url).searchParams.get('jobId') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) {
    return json({ status: 'invalid' });
  }
  const job = await readDeepDiagnosisJobShared(jobId);
  if (!job) return json({ status: 'not-found' });
  if (job.clientTokenHash) {
    const presented = request.headers.get('x-deep-job-token') ?? '';
    const presentedHash = Buffer.from(hashToken(presented));
    const expectedHash = Buffer.from(job.clientTokenHash);
    if (
      presentedHash.length !== expectedHash.length ||
      !timingSafeEqual(presentedHash, expectedHash)
    ) {
      return json({ status: 'forbidden' }, 403);
    }
  }
  return json({
    status: job.status,
    note: job.note,
    diagnosis: job.status === 'done' ? job.diagnosis : undefined,
  });
}
