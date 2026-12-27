// REAL spike (S4, S5). Usage: npm run spike:batch -- clip.mp4 [clip.webm ...]
// Uploads each clip to Vercel Blob (public, tmp/), asks Sign-Speak batch translation to fetch it by URL,
// polls, prints one JSON line per clip. Prints no URLs, no upstream message text, no token parts.
// Calls the paid API (about $0.30 per minute of video). Each clip is sent once.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { put, del } from '@vercel/blob';
import { SIGN_SPEAK_API_BASE } from '../src/lib/config.ts'; // a .ts file, so this needs Node 22.18 or newer

const MIME = { '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm' };
const POLL_EVERY_MS = 3_000;
const POLL_MAX_MS = 5 * 60_000;
const files = process.argv.slice(2);
if (files.length === 0) { console.error('Usage: npm run spike:batch -- <clip> [clip...]'); process.exit(1); }
const key = process.env.SIGN_SPEAK_API_KEY;
const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
if (!key?.startsWith('s8k_sk_')) { console.error('SIGN_SPEAK_API_KEY missing in .env.local'); process.exit(1); }
if (!blobToken) { console.error('BLOB_READ_WRITE_TOKEN missing in .env.local'); process.exit(1); }
const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const code = (b) => (typeof b?.error?.code === 'string' ? b.error.code : typeof b?.error?.type === 'string' ? b.error.type : null);
// Token form: vercel_blob_rw_<storeId>_<secret>. Public URLs live on <storeId lower-cased>.public.blob.vercel-storage.com.
const storeId = blobToken.split('_')[3] ?? '';
const expectedHost = `${storeId.toLowerCase()}.public.blob.vercel-storage.com`;

async function one(file) {
  const ext = path.extname(file).toLowerCase();
  const mime = MIME[ext];
  const row = { clip: path.basename(file), container: mime ?? 'unknown', hostMatchesToken: null, httpStatus: null, jobStatus: null, segmentCount: null, errorCode: null };
  if (!mime) { row.errorCode = 'unsupported_extension'; return row; }
  const bytes = await readFile(file);
  let blob;
  try {
    blob = await put(`tmp/spike-${Date.now()}${ext}`, bytes, { access: 'public', contentType: mime, addRandomSuffix: true });
  } catch { row.errorCode = 'blob_put_failed'; return row; } // failed locally, before any POST
  try {
    row.hostMatchesToken = new URL(blob.url).hostname === expectedHost;
    let res, job;
    try {
      res = await fetch(`${SIGN_SPEAK_API_BASE}/sign/translations`, {
        method: 'POST', headers,
        body: JSON.stringify({ model: 'iris.5.gaze', input: { url: blob.url }, response_format: 'json' }),
        signal: AbortSignal.timeout(60_000),
      });
      row.httpStatus = res.status;
      job = await res.json().catch(() => null);
    } catch (e) {
      row.errorCode = e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'post_timeout_job_may_be_billed' : 'post_failed';
      return row;
    }
    if (!res.ok || typeof job?.id !== 'string') { row.errorCode = code(job) ?? `http_${res.status}`; return row; }
    row.jobStatus = job.status ?? null;
    const deadline = Date.now() + POLL_MAX_MS;
    while (Date.now() < deadline && !['completed', 'failed', 'canceled'].includes(row.jobStatus)) {
      await sleep(POLL_EVERY_MS);
      try {
        const r = await fetch(`${SIGN_SPEAK_API_BASE}/sign/translations/${job.id}`, { headers, signal: AbortSignal.timeout(15_000) });
        const t = await r.json().catch(() => null);
        if (r.status >= 400 && r.status < 500 && r.status !== 429) { row.errorCode = code(t) ?? `poll_http_${r.status}`; return row; }
        if (!r.ok || !t) continue;
        row.jobStatus = t.status ?? row.jobStatus;
        if (t.status === 'completed') row.segmentCount = Array.isArray(t.segments) ? t.segments.length : 0;
        if (t.status === 'failed' || t.status === 'canceled') row.errorCode = code(t) ?? t.status;
      } catch { /* transient poll failure; keep polling until the deadline */ }
    }
    if (!['completed', 'failed', 'canceled'].includes(row.jobStatus)) row.errorCode = 'poll_timeout';
    return row;
  } finally {
    await del(blob.url).catch(() => {});
  }
}

let failed = 0;
for (const f of files) {
  const row = await one(f);
  if (row.jobStatus !== 'completed') failed += 1;
  console.log(JSON.stringify(row));
}
if (failed > 0) process.exitCode = 1;
