// Automated smoke of the main flow: /sign -> book -> library, against the LIVE
// Sign-Speak API with Chromium's fake camera. Prints summaries only: no transcript
// text, secrets or URLs. Requires a running dev server.
import { chromium } from 'playwright';
import { acceptTerms } from './lib/consent.mjs';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';
const STATUS_LIVE = 'Sign now';
let failed = false;

function report(name, checks, extra = {}) {
  console.log(JSON.stringify({ scenario: name, ...extra, checks }, null, 2));
  if (Object.values(checks).some((v) => v !== true)) failed = true;
}

async function scenarioLive() {
  const checks = {};
  let step = 'launch';
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
  try {
    const context = await browser.newContext({ permissions: ['camera'] });
    const page = await context.newPage();
    step = 'open-sign';
    await page.goto(`${BASE_URL}/sign`);
    await acceptTerms(page);
    const start = page.getByRole('button', { name: 'Start', exact: true });
    await start.waitFor({ timeout: 15_000 }); // it is only there once the camera is open
    checks.startEnabled = await start.isEnabled();
    step = 'double-click-start';
    await start.dblclick();
    step = 'wait-live';
    // Exact, and only in the status line: the hint before Start and a button also contain these words.
    await page.getByRole('status').getByText(STATUS_LIVE, { exact: true }).waitFor({ timeout: 90_000 });
    checks.reachedLive = true;
    await page.waitForTimeout(5_000);
    step = 'double-click-stop';
    await page.getByRole('button', { name: 'Stop and make my book' }).dblclick();
    step = 'wait-book';
    await page.waitForURL(/\/book\/[^/]+\/check$/, { timeout: 45_000 }); // the app waits up to 30 seconds for the final text
    checks.navigatedToBook = true;
    step = 'assert-book';
    await page.getByRole('heading', { level: 1, name: 'Check your story' }).waitFor({ timeout: 10_000 });
    checks.title = await page.getByText(/^Story/).first().isVisible();
    checks.noSentencesMessage = await page.getByText("We didn't catch any sentences in this recording. Your video is saved.").isVisible();
    checks.videoElement = (await page.locator('video').count()) > 0;
    step = 'library';
    await page.goto(`${BASE_URL}/`);
    await page.getByRole('link', { name: 'Sign a story' }).waitFor({ timeout: 10_000 });
    await page.getByText('No stories on this device yet.').waitFor({ timeout: 10_000 });
    const bookLinks = await page.locator('a[href^="/book/"]').count();
    checks.exactlyOneBook = bookLinks === 1;
    report('live-flow-double-click', checks, { bookLinks });
  } catch (e) {
    report('live-flow-double-click', { ...checks, completed: false }, { failedStep: step, error: e instanceof Error ? e.name : 'unknown' });
  } finally {
    await browser.close();
  }
}

async function scenarioBlocked() {
  const checks = {};
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ permissions: [] });
    const page = await context.newPage();
    await page.goto(`${BASE_URL}/sign`);
    await acceptTerms(page);
    const alert = page.getByRole('alert').filter({ hasText: /\S/ }).first();
    await alert.waitFor({ timeout: 10_000 });
    const text = await alert.innerText();
    checks.helpVisible = true;
    // Headless Chromium may classify a denied camera as 'unknown'; any camera help text counts.
    checks.cameraHelpText = /camera/i.test(text);
    checks.startNotOffered = (await page.getByRole('button', { name: 'Start', exact: true }).count()) === 0;
    report('camera-blocked', checks, { helpMessageStart: text.slice(0, 40) });
  } catch (e) {
    report('camera-blocked', { ...checks, completed: false }, { error: e instanceof Error ? e.name : 'unknown' });
  } finally {
    await browser.close();
  }
}

const only = process.env.SCENARIO; // optional: 'live' or 'blocked'
if (only !== 'blocked') await scenarioLive();
if (only !== 'live') await scenarioBlocked();
process.exit(failed ? 1 : 0);
