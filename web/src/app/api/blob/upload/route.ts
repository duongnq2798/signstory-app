import { NextResponse } from 'next/server';
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { createRateLimiter } from '@/lib/server/rateLimit';
import { clientKey } from '@/lib/server/clientKey';
import { apiError } from '@/lib/server/apiErrors';
import { blobStoreHost, blobToken } from '@/lib/server/blobUrls';
import { hasConsentHeader } from '@/lib/server/consent';
import { LIMITS, isSwitchedOff } from '@/lib/server/limits';
import { isSameOrigin } from '@/lib/server/origin';
import { uploadPolicy } from '@/lib/server/uploadPolicy';
import { checkShare } from '@/lib/share/shareStore';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const limiter = createRateLimiter({ limit: LIMITS.uploadPerIp, windowMs: 60 * 60_000 });

class PolicyRefusal extends Error {}
class ShareLookupFailed extends Error {}

/** A video under tmp/ goes on to Sign-Speak. A family link does not, so it needs no consent. */
function isForTranslation(body: HandleUploadBody): boolean {
  const { pathname } = (body.payload ?? {}) as { pathname?: unknown };
  return typeof pathname === 'string' && pathname.startsWith('tmp/');
}

const log = (status: number, code: string) =>
  console.error('[blob-upload] refused', { route: 'blob/upload', status, code, requestId: undefined });

export async function POST(req: Request) {
  const token = blobToken();
  if (!token || !blobStoreHost(token)) {
    log(503, 'upload_failed');
    return apiError(503, 'upload_failed');
  }
  let body: HandleUploadBody;
  try {
    body = (await req.json()) as HandleUploadBody;
  } catch {
    return apiError(400, 'bad_request');
  }
  // Only a user's token request is guarded and counted. Upload-completed callbacks come from Vercel's servers, without an Origin.
  if (body?.type === 'blob.generate-client-token') {
    if (!isSameOrigin(req)) return apiError(403, 'forbidden_origin');
    if (isForTranslation(body)) {
      if (!hasConsentHeader(req)) return apiError(403, 'consent_required');
      if (isSwitchedOff('TRANSLATION_OFF')) {
        log(503, 'translation_off');
        return apiError(503, 'translation_off');
      }
    }
    if (isSwitchedOff('UPLOAD_DISABLED')) {
      log(503, 'upload_disabled');
      return apiError(503, 'upload_failed');
    }
    const rl = limiter.check(clientKey(req));
    if (!rl.ok) return apiError(429, 'rate_limited', { 'Retry-After': String(rl.retryAfterS) });
  }
  try {
    const json = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const decision = await uploadPolicy(pathname, clientPayload, {
          checkShare: async (id, t) => {
            try {
              return await checkShare(id, t, Date.now());
            } catch {
              throw new ShareLookupFailed();
            }
          },
        });
        if (!decision.ok) throw new PolicyRefusal(decision.reason);
        return decision.grant;
      },
      // onUploadCompleted is optional and omitted: Vercel never calls back.
    });
    return NextResponse.json(json, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    if (e instanceof PolicyRefusal) {
      log(400, e.message);
      return apiError(400, 'bad_request');
    }
    if (e instanceof ShareLookupFailed) {
      log(502, 'upload_failed');
      return apiError(502, 'upload_failed');
    }
    log(400, 'upload_failed');
    return apiError(400, 'bad_request');
  }
}
