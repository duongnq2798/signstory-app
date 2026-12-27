import { NextResponse } from 'next/server';
import { getServerEnv } from '@/lib/env';
import { cancelTranslation, getTranslation } from '@/lib/signspeak/batch';
import { SignSpeakError } from '@/lib/signspeak/errors';
import { apiError, translateErrorResponse } from '@/lib/server/apiErrors';
import { clientKey } from '@/lib/server/clientKey';
import { LIMITS } from '@/lib/server/limits';
import { isSameOrigin } from '@/lib/server/origin';
import { createRateLimiter } from '@/lib/server/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ID_RE = /^[A-Za-z0-9_-]{1,100}$/;
const polls = createRateLimiter({ limit: LIMITS.pollPerIp, windowMs: 60 * 60_000 });
/** A count of their own: an address that has used up its polls must still be able to stop its job. */
const cancels = createRateLimiter({ limit: LIMITS.pollPerIp, windowMs: 60 * 60_000 });

type Context = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Context) {
  const rl = polls.check(clientKey(req));
  if (!rl.ok) return apiError(429, 'rate_limited', { 'Retry-After': String(rl.retryAfterS) });
  const { id } = await params;
  if (!ID_RE.test(id)) return apiError(400, 'bad_request');
  try {
    const { batchKey, apiBase } = getServerEnv();
    const result = await getTranslation({ apiKey: batchKey, apiBase, id });
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return translateErrorResponse(e, 'translate/[id]');
  }
}

/** Cancels a job that nobody waits for any more. */
export async function DELETE(req: Request, { params }: Context) {
  if (!isSameOrigin(req)) return apiError(403, 'forbidden_origin');
  const rl = cancels.check(clientKey(req));
  if (!rl.ok) return apiError(429, 'rate_limited', { 'Retry-After': String(rl.retryAfterS) });
  const { id } = await params;
  if (!ID_RE.test(id)) return apiError(400, 'bad_request');
  try {
    const { batchKey, apiBase } = getServerEnv();
    await cancelTranslation({ apiKey: batchKey, apiBase, id });
  } catch (e) {
    // A job that has already ended, or that nobody knows, needs no cancelling.
    const gone = e instanceof SignSpeakError && (e.status === 404 || e.code === 'not_cancelable');
    if (!gone) return translateErrorResponse(e, 'translate/[id]');
  }
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}
