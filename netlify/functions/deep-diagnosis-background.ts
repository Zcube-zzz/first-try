import {
  readDeepDiagnosisJob,
  writeDeepDiagnosisJob,
} from '../../src/shared/services/resume/deep-diagnosis-store';
import { runDeepDiagnosis } from '../../src/shared/services/resume/model';
import type { ResumeRequestContext } from '../../src/shared/services/resume/types';

// Netlify Background Function (the `-background` suffix): runs up to
// 15 minutes, so the slow TeleAI model can finish a full diagnosis
// that would blow the 30s synchronous function limit. The client
// polls /api/resume/diagnose/deep?jobId=... for the result.
export default async (request: Request) => {
  let jobId = '';
  try {
    const body = (await request.json()) as {
      jobId?: string;
      input?: ResumeRequestContext;
    };
    jobId = body.jobId ?? '';
    const input = body.input;
    if (!jobId || !input?.resumeText?.trim()) {
      return new Response('Bad request', { status: 400 });
    }

    const existing = await readDeepDiagnosisJob(jobId).catch(() => null);
    const createdAt = existing?.createdAt ?? Date.now();
    await writeDeepDiagnosisJob(jobId, {
      status: 'running',
      createdAt,
      updatedAt: Date.now(),
    });

    const diagnosis = await runDeepDiagnosis(input);
    await writeDeepDiagnosisJob(jobId, {
      status: 'done',
      createdAt,
      updatedAt: Date.now(),
      diagnosis,
      note: diagnosis.generationNote,
    });
    return new Response('ok');
  } catch (error) {
    console.warn(
      `[deep-diagnosis] job failed error=${error instanceof Error ? error.name : 'unknown'}`
    );
    if (jobId) {
      await writeDeepDiagnosisJob(jobId, {
        status: 'failed',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        note: 'background-error',
      }).catch(() => undefined);
    }
    return new Response('error', { status: 500 });
  }
};
