// Automated realtime smoke: drives /dev/realtime with Chromium's fake camera
// against the LIVE Sign-Speak API. Prints a summary only: no transcript text,
// secrets, URLs or ICE credentials. Requires a running dev server.
import { chromium } from 'playwright';
import { acceptTerms } from './lib/consent.mjs';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';
const browser = await chromium.launch({
  headless: true,
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
});
let exitCode = 1;
let step = 'start';
let page;
try {
  const context = await browser.newContext({ permissions: ['camera'], acceptDownloads: true });
  page = await context.newPage();
  await page.goto(`${BASE_URL}/dev/realtime`);
  await acceptTerms(page);
  step = 'click-start';
  await page.getByRole('button', { name: 'Start' }).click();
  step = 'wait-admitted';
  await page.getByTestId('log-type').filter({ hasText: /^session\.admitted$/ }).first().waitFor({ timeout: 60_000 });
  await page.waitForTimeout(8_000);
  step = 'stop';
  await page.getByRole('button', { name: 'Stop' }).click();
  step = 'wait-result';
  await page.getByText('mime:').first().waitFor({ timeout: 45_000 }); // the page waits up to 30 seconds for the final text

  step = 'download';
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download log' }).click(),
  ]);
  const log = JSON.parse(await (await import('node:fs/promises')).readFile(await download.path(), 'utf8'));

  const inTypes = log.rows.filter((r) => r.dir === 'in').map((r) => r.data?.type);
  const count = (t) => inTypes.filter((x) => x === t).length;
  const ended = log.rows.find((r) => r.dir === 'in' && r.data?.type === 'session.ended');
  const noteMime = log.rows.find((r) => r.dir === 'note' && r.data?.recorderMime)?.data.recorderMime;
  const summary = {
    admitted: count('session.admitted') > 0,
    slrStartedAck: count('slr.started') > 0,
    activityEvents: count('sign_activity_detection.activity') + count('hotsign.activity'),
    deltaEvents: count('slr.transcript.delta'),
    doneReceived: count('slr.transcript.done') > 0,
    sessionEndedReason: ended ? (ended.data.reason ?? 'unknown') : null,
    callUrlPresent: Boolean(log.result?.callUrl),
    recorderMime: log.result?.mime ?? noteMime ?? null,
    durationMs: log.result?.durationMs ?? null,
    offsetMs: log.result?.offsetMs ?? null,
    ignoredEvents: log.transcript?.ignoredEvents ?? null,
    segments: log.transcript?.segments?.length ?? 0,
    errors: log.rows
      .filter((r) => r.dir === 'in' && r.data?.type === 'error')
      .map((r) => ({ type: 'error', code: r.data.error?.code ?? r.data.code ?? 'unknown' })),
  };
  console.log(JSON.stringify(summary, null, 2));
  exitCode = summary.admitted && summary.slrStartedAck ? 0 : 1;
} catch (e) {
  console.error('smoke failed at step:', step, '-', e instanceof Error ? e.name : 'unknown');
  // Safe diagnostics: only event type names and the page error name, never payloads.
  try {
    const types = await page.getByTestId('log-type').allInnerTexts();
    console.error('log-type cells:', JSON.stringify(types));
    const alert = await page.getByRole('alert').first().innerText({ timeout: 1000 }).catch(() => null);
    if (alert) console.error('page error:', alert.split(':').slice(0, 2).join(':').slice(0, 120));
  } catch { /* page unavailable */ }
} finally {
  await browser.close();
}
process.exit(exitCode);
