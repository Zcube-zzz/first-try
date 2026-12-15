import {
  readDeepDiagnosisJobMemory,
  writeDeepDiagnosisJobMemory,
} from './deep-diagnosis-memory-store';
import type { DeepDiagnosisJob } from './deep-diagnosis-store';

// Shared job store for the async deep diagnosis (Astra review #1).
// On Vercel, create/background/poll requests may land on different
// instances, so process memory alone loses jobs. When
// BLOB_READ_WRITE_TOKEN is set (Vercel Blob store connected to the
// project), jobs live in a private Blob, readable cross-instance.
// Without the token we fall back to memory (local dev / Netlify),
// keeping the same {status, diagnosis} polling contract.
// Only status + resulting diagnosis + a token hash are stored,
// never resume text. TTL: expired jobs are deleted on read and
// opportunistically swept from memory on write.
const JOB_TTL_MS = 30 * 60 * 1000;

export interface StoredDeepDiagnosisJob extends DeepDiagnosisJob {
  // SHA-256 hex of the client token issued at create time (#4).
  clientTokenHash?: string;
}

// Dynamic import so builds without the Blob dependency installed
// (or without a token) never load it; Vercel installs it from
// package.json when the Blob store is connected.
async function blob() {
  return import(/* webpackIgnore: true */ '@vercel/blob');
}

function blobEnabled() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function pathname(jobId: string) {
  return `deep-diagnosis/${jobId}.json`;
}

export async function writeDeepDiagnosisJobShared(
  jobId: string,
  job: StoredDeepDiagnosisJob
) {
  // Always mirror to memory: same-instance polls stay fast and the
  // fallback path keeps working if Blob errors.
  writeDeepDiagnosisJobMemory(jobId, job);
  if (!blobEnabled()) return;
  try {
    const { put } = await blob();
    await put(pathname(jobId), JSON.stringify(job), {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'application/json',
      cacheControlMaxAge: 0,
    });
  } catch (error) {
    console.warn(
      `[deep-diagnosis] blob write failed error=${error instanceof Error ? error.name : 'unknown'}`
    );
  }
}

export async function readDeepDiagnosisJobShared(
  jobId: string
): Promise<StoredDeepDiagnosisJob | null> {
  let job: StoredDeepDiagnosisJob | null = null;
  if (blobEnabled()) {
    try {
      const { get } = await blob();
      const result = await get(pathname(jobId), {
        access: 'private',
        useCache: false,
      });
      if (result?.stream) {
        job = JSON.parse(
          await new Response(result.stream).text()
        ) as StoredDeepDiagnosisJob;
      }
    } catch (error) {
      console.warn(
        `[deep-diagnosis] blob read failed error=${error instanceof Error ? error.name : 'unknown'}`
      );
    }
  }
  if (!job) {
    job = readDeepDiagnosisJobMemory(
      jobId
    ) as StoredDeepDiagnosisJob | null;
  }
  if (!job) return null;
  if (Date.now() - job.createdAt > JOB_TTL_MS) {
    // TTL cleanup on read (#6).
    if (blobEnabled()) {
      const { del } = await blob();
      await del(pathname(jobId)).catch(() => undefined);
    }
    return null;
  }
  return job;
}
