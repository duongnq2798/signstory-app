// REAL, free: watches the entry while judges use it. It prints numbers only, never a key.
//   node --env-file=.env.local scripts/credit-watch.mjs                       one round
//   SITE_URL=https://… EVERY_MINUTES=60 node --env-file=… scripts/…           a round every hour, until Ctrl+C
// Each round: 1. what the account has spent (GET /usage), 2. the live limit and the budget of each key, when
// SIGN_SPEAK_ADMIN_KEY is set, 3. with SITE_URL: is the first screen up, and does the site still get a client secret?
// No call is opened with that secret, so nothing is charged. It alerts with a sound and "ALERT".
const API = 'https://api.sign-speak.com/v1';
const TOTAL = Number(process.env.CREDITS_TOTAL ?? 400); // $100 of free credit
const MIN_LEFT = Number(process.env.MIN_CREDITS_LEFT ?? 60);
const SINCE = Math.floor(Date.UTC(2026, 11, 20) / 1000);
const DOLLARS_PER_CREDIT = 0.25;
/** iris.5.view and activity detection, live. The model of the draft costs nothing more (measured on 2026-12-26). */
const LIVE_CREDITS_PER_MIN = 1.6 + 0.02;
const CONSENT = { 'x-signstory-consent': '2024-04-09' };

const key = process.env.SIGN_SPEAK_API_KEY?.trim();
const adminKey = process.env.SIGN_SPEAK_ADMIN_KEY?.trim();
const site = process.env.SITE_URL?.replace(/\/+$/, '');
const every = Number(process.env.EVERY_MINUTES ?? 0);

async function ask(url, { bearer, ...init } = {}) {
  const res = await fetch(url, {
    ...init, signal: AbortSignal.timeout(20_000),
    headers: { ...init.headers, ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${res.status} ${body?.error?.code ?? ''}`.trim());
  return body;
}

const n = (value) => Number(value).toFixed(1);

async function spent() {
  const { data } = await ask(`${API}/usage?start_time=${SINCE}&bucket=hour`, { bearer: key });
  const credits = data.reduce((sum, row) => sum + (row.credits ?? 0), 0);
  const lately = data.filter((row) => row.end_time * 1000 > Date.now() - 3_600_000).reduce((sum, row) => sum + (row.credits ?? 0), 0);
  const left = TOTAL - credits;
  const minutes = Math.max(0, Math.floor(left / LIVE_CREDITS_PER_MIN));
  return {
    text: `used ${n(credits)} of ${TOTAL} credits ($${(credits * DOLLARS_PER_CREDIT).toFixed(2)}), ${n(lately)} in this clock hour and the one before, left ${n(left)}: about ${minutes} min of live signing`,
    alert: left < MIN_LEFT,
  };
}

async function keys() {
  const { data } = await ask(`${API}/admin/api_keys?limit=100`, { bearer: adminKey });
  const limits = await ask(`${API}/admin/realtime_limits`, { bearer: adminKey });
  const lines = data.map((k) => `${k.name ?? 'key'}: ${k.credit_usage?.available == null ? 'no limit' : `${n(k.credit_usage.available)} credits left`}`);
  const low = data.some((k) => k.credit_usage?.available != null && k.credit_usage.available < 5);
  return { text: `${limits.max_realtime_sessions} live sessions at once (highest allowed ${limits.max_realtime_sessions_cap}) · ${lines.join(' · ')}`, alert: low };
}

async function firstScreen() {
  const res = await fetch(site, { signal: AbortSignal.timeout(20_000), redirect: 'manual' });
  const ok = res.status === 200 && (await res.text()).includes('SignStory');
  return { text: ok ? 'is up' : `answered ${res.status} without our page`, alert: !ok };
}

async function clientSecret() {
  const body = await ask(`${site}/api/realtime/session`, { method: 'POST', headers: { ...CONSENT, origin: new URL(site).origin } });
  return { text: body?.clientSecret ? 'ready' : 'no client secret came back', alert: !body?.clientSecret };
}

async function round() {
  const checks = [['credit', spent], ...(adminKey ? [['keys', keys]] : []), ...(site ? [['first screen', firstScreen], ['live signing', clientSecret]] : [])];
  const results = await Promise.all(checks.map(async ([name, check]) => {
    try { return { name, ...(await check()) }; } catch (e) { return { name, text: `failed: ${e.name === 'TimeoutError' ? 'no answer in 20 s' : e.message}`, alert: true }; }
  }));
  const alert = results.some((r) => r.alert);
  console.log(`\n${new Date().toLocaleString('en-GB')}${alert ? '  ALERT' : '  ok'}`);
  for (const r of results) console.log(`  ${r.alert ? '!!' : '  '} ${r.name}: ${r.text}`);
  if (alert) for (let i = 0; i < 10; i++) { process.stdout.write('\x07'); await new Promise((r) => setTimeout(r, 400)); }
  return !alert;
}

if (!key) { console.error('SIGN_SPEAK_API_KEY is missing. Run with --env-file=.env.local'); process.exit(2); }
let ok = await round();
while (every > 0) {
  await new Promise((r) => setTimeout(r, every * 60_000));
  ok = await round();
}
process.exit(ok ? 0 : 1);
