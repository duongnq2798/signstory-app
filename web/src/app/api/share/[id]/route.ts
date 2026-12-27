import { NextResponse } from 'next/server';
import { createRateLimiter } from '@/lib/server/rateLimit';
import { clientKey } from '@/lib/server/clientKey';
import { apiError } from '@/lib/server/apiErrors';
import { blobToken } from '@/lib/server/blobUrls';
import { LIMITS } from '@/lib/server/limits';
import { isSameOrigin } from '@/lib/server/origin';
import { isExpired, isShareId, tokenMatches } from '@/lib/share/shareCore';
import { deleteShare, readMeta } from '@/lib/share/shareStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const limiter = createRateLimiter({ limit: LIMITS.revokePerIp, windowMs: 60 * 60_000 });

const log = (status: number, code: string) =>
  console.error('[share] error', { route: 'share/[id]', status, code, requestId: undefined });

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(req)) return apiError(403, 'forbidden_origin');
  // Checked before the id: every well-formed id costs Blob operations.
  const rl = limiter.check(clientKey(req));
  if (!rl.ok) {
    log(429, 'rate_limited');
    return apiError(429, 'rate_limited', { 'Retry-After': String(rl.retryAfterS) });
  }
  const { id } = await params;
  if (!isShareId(id)) return apiError(404, 'not_found');

  let revokeToken: unknown;
  try {
    const body: unknown = await req.json();
    revokeToken = typeof body === 'object' && body !== null ? (body as { revokeToken?: unknown }).revokeToken : undefined;
  } catch {
    return apiError(400, 'bad_request');
  }
  if (typeof revokeToken !== 'string') return apiError(400, 'bad_request');

  if (!blobToken()) {
    log(503, 'share_failed');
    return apiError(503, 'share_failed');
  }
  try {
    const meta = await readMeta(id);
    if (!meta || isExpired(meta, Date.now())) return apiError(404, 'not_found');
    if (!tokenMatches(revokeToken, meta.revokeHash)) return apiError(403, 'forbidden');
    await deleteShare(id);
  } catch {
    log(502, 'share_failed');
    return apiError(502, 'share_failed');
  }
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
