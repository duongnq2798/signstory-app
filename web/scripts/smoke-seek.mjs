// REAL seek probe (spike S4) in Chromium with the fake camera. No Sign-Speak API calls, no credit cost.
// Requires a running dev server. Prints the measured results and fails if a FIXED recording cannot seek.
import { chromium } from 'playwright';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';

const browser = await chromium.launch({ headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
let exitCode = 0;
try {
  const context = await browser.newContext({ permissions: ['camera'] });
  const page = await context.newPage();
  await page.goto(`${BASE_URL}/dev/seek`);
  const out = page.getByTestId('seek-results');
  for (const [label, expected] of [['Probe MP4', 2], ['Probe WebM', 4]]) {
    await page.getByRole('button', { name: label }).click();
    await page.waitForFunction((n) => {
      const el = document.querySelector('[data-testid="seek-results"]');
      return el && JSON.parse(el.textContent || '[]').length >= n;
    }, expected, { timeout: 30_000 });
  }
  const results = JSON.parse(await out.innerText());
  console.log(JSON.stringify({ scenario: 'seek-probe (REAL, Chromium, no API)', results }, null, 2));
  const fixedOk = results.filter((r) => r.variant === 'fixed').every((r) => r.durationFinite && r.seekOk);
  if (!fixedOk) exitCode = 1;
} catch (e) {
  console.log(JSON.stringify({ scenario: 'seek-probe', completed: false, error: e instanceof Error ? e.name : 'unknown' }));
  exitCode = 1;
} finally {
  await browser.close();
}
process.exit(exitCode);
