import { getStore } from '@netlify/blobs';

import type { ResumeDiagnosis } from './types';

// Job state for the async TeleAI deep diagnosis. Only status and the
// resulting diagnosis are stored — never the resume text itself.
export interface DeepDiagnosisJob {
  status: 'pending' | 'running' | 'done' | 'failed';
  createdAt: number;
  updatedAt: number;
  diagnosis?: ResumeDiagnosis;
  note?: string;
}

const STORE_NAME = 'deep-diagnosis';
const JOB_TTL_MS = 24 * 60 * 60 * 1000;

function store() {
  return getStore({ name: STORE_NAME, consistency: 'strong' });
}

export async function writeDeepDiagnosisJob(
  jobId: string,
  job: DeepDiagnosisJob
) {
  await store().setJSON(jobId, job);
}

export async function readDeepDiagnosisJob(
  jobId: string
): Promise<DeepDiagnosisJob | null> {
  const job = (await store().get(jobId, {
    type: 'json',
  })) as DeepDiagnosisJob | null;
  if (!job) return null;
  if (Date.now() - job.createdAt > JOB_TTL_MS) {
    await store()
      .delete(jobId)
      .catch(() => undefined);
    return null;
  }
  return job;
}
