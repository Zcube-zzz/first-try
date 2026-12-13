import { randomUUID } from 'node:crypto';

import {
  readDeepDiagnosisJob,
  writeDeepDiagnosisJob,
} from '../../src/shared/services/resume/deep-diagnosis-store';
import { hasTeleAiConfig } from '../../src/shared/services/resume/model';
import type { ResumeRequestContext } from '../../src/shared/services/resume/types';

// Create/poll endpoint for the async TeleAI deep diagnosis. This lives
// in a Netlify Function (not a Next route) because Netlify Blobs
// context is reliably injected here; inside the Next server handler
// blob reads hang until the platform timeout.
function json(data: unknown, status = 200) {
  return new Response(JSON.stringify({ code: 0, message: 'ok', data }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

export default async (request: Request) => {
  try {
    if (request.method === 'GET') {
      const jobId = new URL(request.url).searchParams.get('jobId') ?? '';
      if (!/^[0-9a-f-]{36}$/i.test(jobId)) {
        return json({ status: 'invalid' }, 400);
      }
      const job = await readDeepDiagnosisJob(jobId);
      if (!job) return json({ status: 'not-found' });
      return json({
        status: job.status,
        note: job.note,
        diagnosis: job.status === 'done' ? job.diagnosis : undefined,
      });
    }

    if (request.method !== 'POST') {
      return json({ status: 'method-not-allowed' }, 405);
    }
    if (!hasTeleAiConfig()) {
      return json({ status: 'unavailable', note: 'no-teleai-config' });
    }
    const input = (await request.json()) as ResumeRequestContext;
    if (!input?.resumeText?.trim() || input.resumeText.length > 60000) {
      return json({ status: 'invalid' }, 400);
    }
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
      return json({ status: 'failed', jobId });
    }
    return json({ status: 'pending', jobId });
  } catch (error) {
    console.warn(
      `[deep-diagnosis] endpoint failed error=${error instanceof Error ? error.name : 'unknown'}`
    );
    return json({ status: 'failed', note: 'endpoint-error' }, 500);
  }
};
