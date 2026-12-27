import { del } from '@vercel/blob';
import { apiError } from '@/lib/server/apiErrors';
import { BLOB_TIMEOUT_MS, blobStoreHost, blobToken, isTmpBlobUrl } from '@/lib/server/blobUrls';
import { clientKey } from '@/lib/server/clientKey';
import { LIMITS } from '@/lib/server/limits';
import { isSameOrigin } from '@/lib/server/origin';
import { createRateLimiter } from '@/lib/server/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const limiter = createRateLimiter({ limit: LIMITS.tmpDeletePerIp, windowMs: 60 * 60_000 });

const log = (status: number, code: string) =>
  console.error('[blob-tmp] error', { route: 'blob/tmp', status, code, requestId: undefined });

/** Deletes the temporary copy of a video as soon as nobody needs it. The daily sweep takes what is left behind. */
export async function DELETE(req: Request) {
  if (!isSameOrigin(req)) return apiError(403, 'forbidden_origin');
  // Checked before the body, so invalid bodies count too.
  const rl = limiter.check(clientKey(req));
  if (!rl.ok) return apiError(429, 'rate_limited', { 'Retry-After': String(rl.retryAfterS) });

  const token = blobToken();
  const host = blobStoreHost(token ?? '');
  if (!token || !host) {
    log(503, 'no_blob_token');
    return apiError(503, 'upload_failed');
  }
  const body = (await req.json().catch(() => null)) as { blobUrl?: unknown } | null;
  const blobUrl = body?.blobUrl;
  if (typeof blobUrl !== 'string' || !isTmpBlobUrl(blobUrl, host)) return apiError(400, 'bad_request');

  try {
    await del(blobUrl, { token, abortSignal: AbortSignal.timeout(BLOB_TIMEOUT_MS) });
  } catch {
    log(502, 'delete_failed');
    return apiError(502, 'upload_failed');
  }
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}
