import { respData } from '@/shared/lib/resp';

export const runtime = 'nodejs';

// Deep diagnosis create/poll lives in the Netlify Function
// /.netlify/functions/deep-diagnosis (Blobs context is not reliably
// available inside the Next server handler). This route only reports
// that so stale clients fail gracefully instead of hanging.
export async function POST() {
  return respData({ status: 'unavailable', note: 'use-netlify-function' });
}

export async function GET() {
  return respData({ status: 'unavailable', note: 'use-netlify-function' });
}
