// Usage: npm run eval -- iris.5.view clip1.mp4 clip2.mp4
// Sends each clip to Sign-Speak batch translation and writes JSON + CSV for kill-gate labelling.
// Failures go to a separate <stamp>-<model>-errors.csv so they never mix into the labelling CSV.
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { SIGN_SPEAK_API_BASE } from '../src/lib/config.ts'; // a .ts file, so this needs Node 22.18 or newer

const ALLOWED_MODELS = ['iris.5.view', 'iris.5.gaze', 'iris.5.glance'];
const MIME = { '.mp4': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm' };
const MAX_INLINE_BYTES = 100 * 1024 * 1024; // inline (base64) request limit
const MAX_POLL_FAILURES = 5;
const [model, ...files] = process.argv.slice(2);

if (!ALLOWED_MODELS.includes(model) || files.length === 0) {
  console.error(`Usage: npm run eval -- <${ALLOWED_MODELS.join('|')}> <clip> [clip...]`);
  process.exit(1);
}
const key = process.env.SIGN_SPEAK_API_KEY;
if (!key?.startsWith('s8k_sk_')) { console.error('SIGN_SPEAK_API_KEY missing in .env.local'); process.exit(1); }
const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const snip = (s) => String(s ?? '').slice(0, 200);

class ClipError extends Error {
  constructor(message, { jobId, fatal } = {}) { super(message); this.jobId = jobId; this.fatal = fatal; }
}

// Returns { jobId, job }. Calls onJob(id) as soon as the POST has created a job.
async function translate(file, onJob) {
  const mime = MIME[path.extname(file).toLowerCase()];
  if (!mime) throw new ClipError(`${file}: unsupported extension`);
  const { size } = await stat(file);
  if (size * 4 / 3 > MAX_INLINE_BYTES) {
    throw new ClipError(`${file}: ${(size / 1048576).toFixed(1)} MB is too large for inline upload (base64 limit 100 MB); no API call made`);
  }
  const sizeMb = size / 1048576;
  const postTimeout = Math.min(Math.max(120_000, 30_000 + sizeMb * 4_000), 10 * 60_000);
  const data = (await readFile(file)).toString('base64');

  let res, text;
  try {
    res = await fetch(`${SIGN_SPEAK_API_BASE}/sign/translations`, {
      method: 'POST', headers,
      body: JSON.stringify({ model, input: { data, mime_type: mime }, response_format: 'json' }),
      signal: AbortSignal.timeout(postTimeout),
    });
    text = await res.text();
  } catch (e) {
    if (e?.name === 'TimeoutError' || e?.name === 'AbortError') {
      throw new ClipError(`${file}: POST timed out; a job may have been created and billed. Check usage before re-running this clip.`);
    }
    throw new ClipError(`${file}: POST failed: ${e?.message ?? e}`);
  }
  let job;
  try { job = JSON.parse(text); } catch { job = null; }
  if (!res.ok || job === null) {
    throw new ClipError(`${file}: HTTP ${res.status} ${snip(job ? JSON.stringify(job.error ?? job) : text)}`);
  }
  if (typeof job.id !== 'string' || !job.id) {
    throw new ClipError(`${file}: POST response has no job id: ${snip(text)}`);
  }
  const jobId = job.id;
  onJob(jobId);

  const deadline = Date.now() + 10 * 60_000;
  let delay = 2000;
  let failures = 0;
  while (Date.now() < deadline) {
    await sleep(delay);
    delay = Math.min(Math.round(delay * 1.5), 10_000);
    let t;
    try {
      const r = await fetch(`${SIGN_SPEAK_API_BASE}/sign/translations/${jobId}`, { headers, signal: AbortSignal.timeout(30_000) });
      const body = await r.text();
      if (r.status >= 400 && r.status < 500 && r.status !== 429) {
        throw new ClipError(`${file}: job ${jobId}: poll HTTP ${r.status} ${snip(body)}`, { jobId, fatal: true });
      }
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      try { t = JSON.parse(body); } catch { throw new Error('non-JSON poll response'); }
      failures = 0;
    } catch (e) {
      if (e instanceof ClipError && e.fatal) throw e;
      failures += 1;
      if (failures >= MAX_POLL_FAILURES) {
        throw new ClipError(`${file}: job ${jobId}: ${failures} consecutive poll failures (last: ${e?.message ?? e})`, { jobId });
      }
      delay = Math.min(delay * 2, 10_000); // extra backoff after a failed poll
      continue;
    }
    if (t.status === 'completed') return { jobId, job: t };
    if (t.status === 'failed' || t.status === 'canceled') {
      throw new ClipError(`${file}: job ${jobId}: ${t.status} ${JSON.stringify(t.error)}`, { jobId });
    }
  }
  throw new ClipError(`${file}: job ${jobId}: timed out after 10 minutes`, { jobId });
}

const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const secs = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' && v !== undefined ? Number(v).toFixed(3) : '');
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
await mkdir('eval-results', { recursive: true });
const outBase = path.join('eval-results', `${stamp}-${model}`);
const results = [];
const saveJson = () => writeFile(`${outBase}.json`, JSON.stringify({ model, results }, null, 2));

for (const file of files) {
  const clip = path.basename(file);
  process.stdout.write(`Translating ${clip} with ${model}...\n`);
  let jobId;
  try {
    const out = await translate(file, (id) => { jobId = id; console.log(`job ${id} created for ${clip}`); });
    const t = out.job;
    results.push({ clip, jobId: out.jobId, job: t });
    const n = Array.isArray(t.segments) ? t.segments.length : 0;
    console.log(`ok (${n} segments, confidence ${t.confidence ?? 'n/a'})`);
  } catch (e) {
    const msg = String(e?.message ?? e);
    results.push({ clip, jobId: e?.jobId ?? jobId, error: msg });
    console.log(`FAILED: ${msg}`);
    if (msg.includes('unsupported_media')) {
      console.log('Hint: convert with `ffmpeg -i in.mov -c:v libx264 -an out.mp4` and retry; record the container in the spike findings (S4).');
    }
  }
  await saveJson();
}

const rows = [['clip', 'segment', 'start_s', 'end_s', 'iris_text', 'signer_english', 'edit_category'].join(',')];
const errRows = [['clip', 'job_id', 'error'].join(',')];
let failed = 0;
for (const r of results) {
  if (r.error) { failed += 1; errRows.push([r.clip, r.jobId ?? '', r.error].map(csvCell).join(',')); continue; }
  const segs = Array.isArray(r.job.segments) ? r.job.segments : [];
  if (segs.length === 0) {
    rows.push([csvCell(r.clip), csvCell('-'), '', '', csvCell(r.job.text ?? ''), csvCell(''), csvCell('NO_SEGMENTS')].join(','));
    continue;
  }
  segs.forEach((s, i) => rows.push([csvCell(r.clip), i + 1, secs(s.start), secs(s.end), csvCell(s.text), csvCell(''), csvCell('')].join(',')));
}
const BOM = '\uFEFF';
await writeFile(`${outBase}.csv`, BOM + rows.join('\r\n') + '\r\n');
console.log(`Wrote ${outBase}.json and ${outBase}.csv`);
if (failed > 0) {
  await writeFile(`${outBase}-errors.csv`, BOM + errRows.join('\r\n') + '\r\n');
  console.log(`Wrote ${outBase}-errors.csv`);
}
console.log('Label edit_category per row: none | minor (meaning kept) | substantive (meaning wrong or missing).');
console.log('Kill-gate: if >50% of rows are "substantive" on the median clip, pivot to SignVault.');
if (failed > 0) {
  process.exitCode = 1;
  console.log(`${failed} of ${files.length} clips failed. Do not compute the kill-gate rate until they are re-run.`);
} else {
  console.log(`All ${files.length} clips succeeded.`);
}
