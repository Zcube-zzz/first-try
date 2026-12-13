import type { DeepDiagnosisJob } from './deep-diagnosis-store';

// In-memory job store for Vercel: the deep diagnosis runs via
// Next.js after() in the same function instance that created the
// job, and Fluid compute reuses instances, so polling normally hits
// the same process. Jobs are short-lived; a cold instance simply
// reports not-found and the client keeps the fast sync result.
// Only status + resulting diagnosis are stored, never resume text.
const JOB_TTL_MS = 30 * 60 * 1000;

const globalStore = globalThis as typeof globalThis & {
  __deepDiagnosisJobs?: Map<string, DeepDiagnosisJob>;
};

function jobs() {
  if (!globalStore.__deepDiagnosisJobs) {
    globalStore.__deepDiagnosisJobs = new Map();
  }
  return globalStore.__deepDiagnosisJobs;
}

export function writeDeepDiagnosisJobMemory(
  jobId: string,
  job: DeepDiagnosisJob
) {
  const map = jobs();
  const now = Date.now();
  for (const [id, existing] of map) {
    if (now - existing.createdAt > JOB_TTL_MS) map.delete(id);
  }
  map.set(jobId, job);
}

export function readDeepDiagnosisJobMemory(
  jobId: string
): DeepDiagnosisJob | null {
  const job = jobs().get(jobId);
  if (!job) return null;
  if (Date.now() - job.createdAt > JOB_TTL_MS) {
    jobs().delete(jobId);
    return null;
  }
  return job;
}
