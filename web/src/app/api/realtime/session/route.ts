import { NextResponse } from 'next/server';
import { EnvError, getServerEnv } from '@/lib/env';
import { mintClientSecret } from '@/lib/signspeak/mint';
import { SignSpeakError } from '@/lib/signspeak/errors';
import { createRateLimiter } from '@/lib/server/rateLimit';
import { clientKey } from '@/lib/server/clientKey';
import { hasConsentHeader } from '@/lib/server/consent';
import { LIMITS, isSwitchedOff } from '@/lib/server/limits';
import { isSameOrigin } from '@/lib/server/origin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const limiter = createRateLimiter({ limit: LIMITS.livePerIp, windowMs: 60 * 60_000 });
const ceiling = createRateLimiter({ limit: LIMITS.liveGlobal, windowMs: 60 * 60_000 });

function fail(status: number, code: string, message: string, headers?: Record<string, string>) {
  return NextResponse.json({ error: { code, message } }, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return fail(403, 'forbidden_origin', 'Forbidden.');
  if (!hasConsentHeader(req)) return fail(403, 'consent_required', 'Please accept the terms first.');
  if (isSwitchedOff('TRANSLATION_OFF')) {
    console.error('[realtime/session] refused', { status: 503, code: 'translation_off' });
    return fail(503, 'translation_off', 'Translation is off right now.');
  }
  const rl = limiter.check(clientKey(req));
  if (!rl.ok) {
    return fail(429, 'rate_limited', 'Too many live sessions from this network. Try again later.', { 'Retry-After': String(rl.retryAfterS) });
  }
  try {
    const env = getServerEnv();
    // Right before the paid call, so a request refused above does not use up the ceiling.
    const cap = ceiling.check('global');
    if (!cap.ok) {
      console.error('[realtime/session] refused', { status: 429, code: 'global_limit' });
      return fail(429, 'busy', 'Live translation is busy. Try again later.', { 'Retry-After': String(cap.retryAfterS) });
    }
    const result = await mintClientSecret(env);
    return NextResponse.json({ ...result, ...(env.batchKey !== env.apiKey && { batchApart: true }) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    if (e instanceof SignSpeakError) {
      console.error('[mint] upstream error', { status: e.status, code: e.code, requestId: e.requestId });
      if (e.status === 402 || (e.status === 429 && e.code === 'quota_exceeded')) {
        const { apiKey, batchKey } = getServerEnv();
        // Whole videos are paid from another account, so they can still be translated.
        if (batchKey !== apiKey) return fail(503, 'live_disabled', 'Live translation is turned off right now.');
        return fail(402, 'credits_exhausted', 'Translation is off right now.');
      }
      if (e.status === 429) return fail(429, 'busy', 'Live translation is busy. Try again later.');
      if (e.code === 'realtime_disabled') return fail(503, 'live_disabled', 'Live translation is turned off right now.');
      return fail(502, 'mint_failed', 'Could not start live translation.');
    }
    if (e instanceof EnvError) {
      console.error('[realtime/session] config missing', e.variable);
      return fail(503, 'live_disabled', 'Live translation is turned off right now.');
    }
    if (e instanceof Error && e.name === 'TimeoutError') {
      console.error('[mint] timeout');
      return fail(504, 'mint_timeout', 'Live translation took too long to answer.');
    }
    console.error('[mint] unexpected', e instanceof Error ? e.name : typeof e);
    return fail(502, 'mint_failed', 'Could not start live translation.');
  }
}
