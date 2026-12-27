// REAL and free: asks a deployed address whether it is safe to hand out. It opens no live session, uploads nothing and makes no family link.
//
//   BASE_URL=https://... node scripts/check-deploy.mjs
//
// Run it from a computer that is not signed in to Vercel: a deployment behind a login fails the first check.
import { CONSENT_HEADER, CONSENT_VERSION } from '../src/lib/consentTerms.ts'; // a .ts file, so this needs Node 22.18 or newer

const BASE = new URL(process.env.BASE_URL ?? 'http://localhost:3000').origin;
const PAGES = ['/', '/sign', '/upload', '/sample', '/record', '/about'];
/** How a Sign-Speak key and a Blob token begin, and two names of ours. The name BLOB_READ_WRITE_TOKEN stands in a message of Vercel's own package. */
const SECRETS = ['s8k_', 'vercel_blob_rw_', 'SIGN_SPEAK_API_KEY', 'CRON_SECRET'];
const HEADERS = {
  'x-content-type-options': /nosniff/, 'referrer-policy': /strict-origin-when-cross-origin/, 'permissions-policy': /camera=\(self\).*microphone=\(\)/,
  'content-security-policy': /frame-ancestors 'none'/, 'x-robots-tag': /noindex/,
};

let failed = 0;
function check(what, ok, found = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${ok || found === '' ? '' : `  (${found})`}`);
}
const ask = (path, init) => fetch(BASE + path, { redirect: 'manual', signal: AbortSignal.timeout(20_000), ...init });
const send = (path, body, headers = {}, method = 'POST') =>
  ask(path, { method, headers: { 'content-type': 'application/json', origin: BASE, ...headers }, body: JSON.stringify(body) });
const codeOf = async (res) => { const text = await res.text(); try { return JSON.parse(text).error?.code ?? '-'; } catch { return '-'; } };

const seen = new Map();
await Promise.all(PAGES.map(async (path) => {
  const res = await ask(path);
  const html = await res.text();
  check(`${path} opens without a login`, res.status === 200 && html.includes('SignStory'), `${res.status} ${res.headers.get('location') ?? ''}`);
  seen.set(path, { res, html });
}));
for (const [name, value] of Object.entries(HEADERS)) {
  const got = seen.get('/').res.headers.get(name) ?? '';
  check(`header ${name}`, value.test(got), got || 'missing');
}

const family = await ask('/s/0000000000000000000000');
check('a family link that never was says so, and tells no other site where the reader came from',
  family.status < 500 && /no-referrer/.test(family.headers.get('referrer-policy') ?? ''), `${family.status} ${family.headers.get('referrer-policy')}`);
for (const path of ['/dev/seek', '/dev/realtime']) {
  const { status } = await ask(path);
  check(`${path} is not there`, status === 404, status);
}

const agreed = { [CONSENT_HEADER]: CONSENT_VERSION };
const token = (pathname) => ({ type: 'blob.generate-client-token', payload: { pathname, multipart: false, clientPayload: null } });
const refusals = [
  ['live session without consent', '/api/realtime/session', {}, {}, 'consent_required'],
  ['live session from another site', '/api/realtime/session', {}, { ...agreed, origin: 'https://example.com' }, 'forbidden_origin'],
  ['live session without an origin', '/api/realtime/session', {}, { ...agreed, origin: '' }, 'forbidden_origin'],
  ['translation without consent', '/api/translate', { blobUrl: 'x' }, {}, 'consent_required'],
  ['translation from another site', '/api/translate', { blobUrl: 'x' }, { ...agreed, origin: 'https://example.com' }, 'forbidden_origin'],
  ['upload for a translation without consent', '/api/blob/upload', token('tmp/check.mp4'), {}, 'consent_required'],
  ['upload from another site', '/api/blob/upload', token('tmp/check.mp4'), { ...agreed, origin: 'https://example.com' }, 'forbidden_origin'],
  ['family link from another site', '/api/share', {}, { origin: 'https://example.com' }, 'forbidden_origin'],
];
await Promise.all(refusals.map(async ([what, path, body, headers, want]) => {
  const res = await send(path, body, headers);
  const code = await codeOf(res);
  check(`${what} is refused`, res.status === 403 && code === want, `${res.status} ${code}`);
}));
const foreign = await send('/api/translate', { blobUrl: 'https://example.com/tmp/a.mp4' }, agreed);
check('a video at another address is not translated', foreign.status === 400, foreign.status);
const wipe = await send('/api/blob/tmp', { blobUrl: 'https://example.com/tmp/a.mp4' }, agreed, 'DELETE');
check('a file at another address is not deleted', wipe.status === 400, wipe.status);
const sweep = await ask('/api/cron/sweep');
check('the daily clean-up needs its secret', sweep.status === 401, sweep.status);

/** Every script that the pages load, and every script that those scripts name. */
const scripts = new Set();
const find = (text) => [...text.matchAll(/(?:\/_next\/)?static\/(?:immutable\/)?chunks\/[\w./~%[\]()-]+\.js/g)].map((m) => `/_next/${m[0].replace(/^\/_next\//, '')}`);
let queue = [...seen.values()].flatMap(({ html }) => find(html));
let leak = '';
while (queue.length) {
  const batch = [...new Set(queue)].filter((path) => !scripts.has(path));
  batch.forEach((path) => scripts.add(path));
  queue = (await Promise.all(batch.map(async (path) => {
    const res = await ask(path);
    const text = res.ok ? await res.text() : '';
    const hit = res.ok ? SECRETS.find((s) => text.includes(s)) : `answer ${res.status}`;
    if (hit) leak += ` ${hit} in ${path}`;
    return find(text);
  }))).flat();
}
for (const [path, { html }] of seen) { const hit = SECRETS.find((s) => html.includes(s)); if (hit) leak += ` ${hit} in ${path}`; }
check(`no secret in ${scripts.size} scripts and ${seen.size} pages`, scripts.size > 0 && !leak, leak.trim() || 'no script found');

console.log(failed ? `\n${failed} FAILED at ${BASE}` : `\nREAL: every check passed at ${BASE}`);
process.exitCode = failed ? 1 : 0;
