// REAL smoke (Sign-Speak batch, about $0.05 per translated clip) for the Upload screen.
// Usage: npm run smoke:upload -- <clip.mp4> [--expect-empty]
//   default:        the clip must produce a book with at least one sentence (needs a consented signing clip).
//   --expect-empty: the clip has no signer; the book must open and say that no sentences were found.
// HOST_RULES='MAP vercel.com <address>' is for a network where an upload to the store crawls.
// Requires a running server (BASE_URL). Prints check names with true/false and counts only, never sentence text.
import { chromium } from 'playwright';
import { acceptTerms } from './lib/consent.mjs';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';
const args = process.argv.slice(2);
const expectEmpty = args.includes('--expect-empty');
const clip = args.find((a) => !a.startsWith('--'));
if (!clip) { console.error('usage: smoke-upload.mjs <clip.mp4> [--expect-empty]'); process.exit(2); }
const EMPTY_LINE = 'IRIS 5 found no sentences. This is still your story.';

const seen = (locator, timeout = 10_000) => locator.waitFor({ timeout }).then(() => true, () => false);
const checks = {};
const info = {};
let step = 'launch';
const browser = await chromium.launch({ headless: true, args: process.env.HOST_RULES ? [`--host-resolver-rules=${process.env.HOST_RULES}`] : [] });
try {
  const page = await (await browser.newContext()).newPage();
  let translateRequests = 0;
  let copyDeleted;
  page.on('response', (r) => { if (r.request().method() === 'DELETE' && new URL(r.url()).pathname === '/api/blob/tmp') copyDeleted = r.status(); });
  page.on('request', (r) => { if (new URL(r.url()).pathname.startsWith('/api/translate')) translateRequests++; });

  /** One screen from the choice of a file to its translation. The question comes once in a tab. */
  const translate = async (file) => {
    await page.goto(`${BASE_URL}/upload`);
    if (await seen(page.getByRole('button', { name: 'Continue', exact: true }), 3_000)) await acceptTerms(page);
    await page.getByLabel(/Signed video/).setInputFiles(file);
  };
  const go = page.getByRole('button', { name: 'Translate this video' });

  step = 'refusal';
  await translate({ name: 'tiny.mp4', mimeType: 'video/mp4', buffer: Buffer.from([0]) });
  checks.unreadableRefused = await seen(page.getByRole('alert').filter({ hasText: 'cannot' }).first(), 15_000);
  checks.unreadableCannotBeSent = !(await go.isVisible()) && translateRequests === 0;

  step = 'real-upload';
  await translate(clip);
  const from = Date.now();
  await go.click();
  checks.uploads = await seen(page.getByText(/^Uploading your video\./).first(), 15_000);
  checks.thenTranslates = await seen(page.getByRole('listitem').filter({ hasText: 'Translating' }), 3 * 60_000);
  info.uploadSeconds = Math.round((Date.now() - from) / 1000);
  await page.waitForURL(/\/book\/[^/]+\/check/, { timeout: 5 * 60_000 });
  info.seconds = Math.round((Date.now() - from) / 1000);
  checks.bookOpened = await seen(page.getByRole('heading', { level: 1, name: 'Check your story' }), 15_000);
  info.pageCount = await page.evaluate(() => new Promise((resolve, reject) => {
    const q = indexedDB.open('signstory');
    q.onerror = () => reject(q.error);
    q.onsuccess = () => {
      const all = q.result.transaction('pages').objectStore('pages').count();
      all.onsuccess = () => { q.result.close(); resolve(all.result); };
    };
  }));
  if (expectEmpty) {
    checks.saysThatItIsEmpty = await seen(page.getByText(EMPTY_LINE), 10_000);
    checks.noPages = info.pageCount === 0;
  } else {
    checks.atLeastOneSentence = info.pageCount >= 1;
  }
  for (const end = Date.now() + 15_000; copyDeleted === undefined && Date.now() < end;) await page.waitForTimeout(250);
  checks.temporaryCopyDeleted = copyDeleted === 200 || copyDeleted === 204;

  console.log(JSON.stringify({ scenario: `REAL upload (${expectEmpty ? 'expect-empty' : 'expect >=1 sentence'})`, checks, info }, null, 2));
} catch (e) {
  console.log(JSON.stringify({ scenario: 'REAL upload', failedStep: step, checks, info, error: e instanceof Error ? e.name : 'unknown' }, null, 2));
  if (process.env.DEBUG_SMOKE) console.error(e);
  checks.completed = false;
} finally {
  await browser.close();
}
process.exit(Object.values(checks).every((v) => v === true) ? 0 : 1);
