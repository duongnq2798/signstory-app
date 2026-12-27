import { NextResponse } from 'next/server';
import { getServerEnv } from '@/lib/env';
import { createTranslation } from '@/lib/signspeak/batch';
import { createRateLimiter } from '@/lib/server/rateLimit';
import { clientKey } from '@/lib/server/clientKey';
import { apiError, translateErrorResponse } from '@/lib/server/apiErrors';
import { blobStoreHost, isTmpBlobUrl } from '@/lib/server/blobUrls';
import { hasConsentHeader } from '@/lib/server/consent';
import { LIMITS, isSwitchedOff } from '@/lib/server/limits';
import { isSameOrigin } from '@/lib/server/origin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const limiter = createRateLimiter({ limit: LIMITS.translatePerIp, windowMs: 60 * 60_000 });
const ceiling = createRateLimiter({ limit: LIMITS.translateGlobal, windowMs: 60 * 60_000 });

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return apiError(403, 'forbidden_origin');
  if (!hasConsentHeader(req)) return apiError(403, 'consent_required');
  if (isSwitchedOff('TRANSLATION_OFF')) {
    console.error('[translate] refused', { route: 'translate', status: 503, code: 'translation_off' });
    return apiError(503, 'translation_off');
  }
  // Checked before the body, so invalid bodies count too.
  const rl = limiter.check(clientKey(req));
  if (!rl.ok) return apiError(429, 'rate_limited', { 'Retry-After': String(rl.retryAfterS) });

  const host = blobStoreHost(process.env.BLOB_READ_WRITE_TOKEN ?? '');
  if (!host) {
    console.error('[translate] blob store not configured', { route: 'translate', status: 503, code: 'no_blob_token' });
    return apiError(503, 'translate_failed');
  }

  const body: unknown = await req.json().catch(() => null);
  const blobUrl = typeof body === 'object' && body !== null ? (body as { blobUrl?: unknown }).blobUrl : undefined;
  if (typeof blobUrl !== 'string' || !isTmpBlobUrl(blobUrl, host)) return apiError(400, 'bad_request');

  try {
    const { batchKey, apiBase } = getServerEnv();
    // Right before the paid call, so a request refused above does not use up the ceiling.
    const cap = ceiling.check('global');
    if (!cap.ok) {
      console.error('[translate] refused', { route: 'translate', status: 429, code: 'global_limit' });
      return apiError(429, 'busy', { 'Retry-After': String(cap.retryAfterS) });
    }
    const { id } = await createTranslation({ apiKey: batchKey, apiBase, url: blobUrl });
    return NextResponse.json({ id }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return translateErrorResponse(e, 'translate');
  }
}
