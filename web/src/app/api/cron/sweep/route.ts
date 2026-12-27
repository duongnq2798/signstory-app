import { createHash, timingSafeEqual } from 'node:crypto';
import { del, list } from '@vercel/blob';
import { NextResponse } from 'next/server';
import { envText } from '@/lib/env';
import { apiError } from '@/lib/server/apiErrors';
import { BLOB_TIMEOUT_MS, blobToken } from '@/lib/server/blobUrls';
import { isShareId, type ShareMeta } from '@/lib/share/shareCore';
import { readMeta } from '@/lib/share/shareStore';
import { planSweep, type BlobEntry } from '@/lib/share/sweep';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ROUTE = 'cron/sweep';
const LIST_LIMIT = 1000;
const DEL_CHUNK = 100;
const META_CONCURRENCY = 5;

const log = (status: number, code: string) =>
  console.error('[sweep] error', { route: ROUTE, status, code, requestId: undefined });
const signal = () => AbortSignal.timeout(BLOB_TIMEOUT_MS);
const sha = (s: string) => createHash('sha256').update(s, 'utf8').digest();

function authorized(header: string | null, secret: string): boolean {
  return timingSafeEqual(sha(header ?? ''), sha(`Bearer ${secret}`));
}

async function listPrefix(prefix: string, token: string): Promise<BlobEntry[]> {
  const r = await list({ prefix, limit: LIST_LIMIT, token, abortSignal: signal() });
  return r.blobs.map((b) => ({ pathname: b.pathname, uploadedAt: new Date(b.uploadedAt).getTime() }));
}

/** Reads metas for the given ids, at most META_CONCURRENCY at a time. A failed read leaves the id out (planSweep keeps it). */
async function readMetas(ids: string[]): Promise<Map<string, ShareMeta | null>> {
  const metas = new Map<string, ShareMeta | null>();
  let next = 0;
  const worker = async () => {
    while (next < ids.length) {
      const id = ids[next++];
      try {
        metas.set(id, await readMeta(id));
      } catch {
        /* could not read this run: keep the share */
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(META_CONCURRENCY, ids.length) }, worker));
  return metas;
}

export async function GET(req: Request) {
  const secret = envText(process.env, 'CRON_SECRET');
  if (!secret) {
    log(503, 'sweep_failed');
    return apiError(503, 'sweep_failed');
  }
  if (!authorized(req.headers.get('authorization'), secret)) return apiError(401, 'unauthorized');
  const token = blobToken();
  if (!token) {
    log(503, 'sweep_failed');
    return apiError(503, 'sweep_failed');
  }

  try {
    const [tmp, shares] = await Promise.all([listPrefix('tmp/', token), listPrefix('shares/', token)]);
    const blobs = [...tmp, ...shares];
    const ids = new Set<string>();
    for (const b of shares) {
      const m = /^shares\/([^/]+)\/[^/]+$/.exec(b.pathname);
      if (m && isShareId(m[1])) ids.add(m[1]);
    }
    const metas = await readMetas([...ids]);
    const planned = planSweep(blobs, metas, Date.now());
    for (let i = 0; i < planned.length; i += DEL_CHUNK) {
      await del(planned.slice(i, i + DEL_CHUNK), { token, abortSignal: signal() });
    }
    return NextResponse.json({ deleted: planned.length }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    log(502, 'sweep_failed');
    return apiError(502, 'sweep_failed');
  }
}
