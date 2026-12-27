import { NextResponse } from 'next/server';
import { createRateLimiter } from '@/lib/server/rateLimit';
import { clientKey } from '@/lib/server/clientKey';
import { apiError } from '@/lib/server/apiErrors';
import { blobToken } from '@/lib/server/blobUrls';
import { LIMITS, isSwitchedOff } from '@/lib/server/limits';
import { isSameOrigin } from '@/lib/server/origin';
import { newRevokeToken, newShareId, newShareMeta, validateSharedBook, type SharedBookRefusal } from '@/lib/share/shareCore';
import { writeShare } from '@/lib/share/shareStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const limiter = createRateLimiter({ limit: LIMITS.sharePerIp, windowMs: 60 * 60_000 });
const MAX_BODY_CHARS = 512 * 1024;

const log = (status: number, code: string) =>
  console.error('[share] error', { route: 'share', status, code, requestId: undefined });

/** Every 400 looks the same to the caller; the log says why, with a fixed reason code. */
function badRequest(reason: SharedBookRefusal | 'body_too_large' | 'bad_json') {
  log(400, reason);
  return apiError(400, 'bad_request');
}

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return apiError(403, 'forbidden_origin');
  if (isSwitchedOff('SHARE_DISABLED')) {
    log(503, 'share_disabled');
    return apiError(503, 'share_failed');
  }
  const rl = limiter.check(clientKey(req));
  if (!rl.ok) {
    log(429, 'rate_limited');
    return apiError(429, 'rate_limited', { 'Retry-After': String(rl.retryAfterS) });
  }
  if (!blobToken()) {
    log(503, 'share_failed');
    return apiError(503, 'share_failed');
  }
  let input: unknown;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY_CHARS) return badRequest('body_too_large');
    input = JSON.parse(text);
  } catch {
    return badRequest('bad_json');
  }
  const v = validateSharedBook(input);
  if (!v.ok) return badRequest(v.reason);

  const now = Date.now();
  const id = newShareId();
  const revokeToken = newRevokeToken();
  const meta = newShareMeta(revokeToken, now);
  try {
    await writeShare(id, meta, v.book);
  } catch {
    log(502, 'share_failed');
    return apiError(502, 'share_failed');
  }
  return NextResponse.json(
    { id, url: `${new URL(req.url).origin}/s/${id}`, expiresAt: meta.expiresAt, revokeToken },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
