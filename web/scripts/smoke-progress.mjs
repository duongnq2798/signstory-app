// MOCKED: how far an upload is, against a store on this computer that is fast, slow, stands still, or speaks HTTP/1.1 only,
// and what happens to a share that is left halfway. Free: nothing reaches Vercel or Sign-Speak. Needs a running server:
//   BASE_URL=http://localhost:3000 npm run smoke:progress
// With OUT=<folder> it also keeps pictures of the states, at a laptop's and a phone's size.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { SHARE_ID, startFront, startStore } from './lib/blobStore.mjs';
import { acceptTerms } from './lib/consent.mjs';
import { seedBook, stored } from './lib/seed.mjs';
import { makeTestClip } from './lib/testClip.mjs';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';
const OUT = process.env.OUT;
const BOOK = 'mocked-book';
const SLOW = 'Your connection is slow. The upload is still trying. Your video is safe on this device.';
const LINK = `DELETE /api/share/${SHARE_ID}`;
if (OUT) mkdirSync(OUT, { recursive: true });

const checks = {};
const info = {};
const seen = (locator, timeout = 10_000) => locator.waitFor({ timeout }).then(() => true, () => false);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** One store, one browser, one approved book whose video is about `seconds` / 5 MB. */
async function scene(name, habit, act, { seconds = 12, ...how } = {}) {
  const store = await startStore({ habit, ...how });
  const front = await startFront(BASE_URL);
  const browser = await chromium.launch({ args: store.args });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 633 } })).newPage();
    await seedBook(page, { baseUrl: front.url, pages: [{ approved: true }, { approved: true }], book: { status: 'approved' }, seconds });
    await act({ page, store, front });
  } catch (e) {
    checks[`${name}: completed`] = false;
    info[name] = e instanceof Error ? e.message.split('\n')[0] : 'unknown';
  } finally {
    await browser.close();
    front.close();
    store.close();
  }
}

const line = (page) => page.getByRole('group', { name: 'Uploading the book for your family.' });
const number = async (page) => Number(/(\d+) of 100 percent/.exec(await line(page).innerText({ timeout: 1_000 }).catch(() => ''))?.[1] ?? NaN);

async function startShare(page, front) {
  await page.goto(`${front.url}/book/${BOOK}/share`);
  const button = page.getByRole('button', { name: 'Share with family' });
  await button.waitFor();
  for (const box of await page.getByRole('checkbox').all()) await box.check();
  await button.focus();
  await page.keyboard.press('Enter');
}
/** Every number that is on the screen until the upload has ended. */
async function numbers(page) {
  const list = [];
  while (await line(page).isVisible()) {
    const n = await number(page);
    if (!Number.isNaN(n) && n !== list.at(-1)) list.push(n);
    await wait(100);
  }
  return list;
}
async function pictures(page, name) {
  if (!OUT) return;
  for (const [width, height] of [[1366, 633], [390, 664]]) {
    await page.setViewportSize({ width, height });
    await page.getByRole('progressbar').first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: join(OUT, `${name}-${width}.png`) });
  }
  await page.setViewportSize({ width: 1366, height: 633 });
}
/** The mark at the left of the top bar. */
const home = (page) => page.getByRole('link', { name: 'SignStory', exact: true });
const shared = (page) => seen(page.getByRole('button', { name: 'Copy link' }), 60_000);

await scene('fast', 'fast', async ({ page, store, front }) => {
  await startShare(page, front);
  checks['fast: the link is there'] = await shared(page);
  checks['fast: one upload, whole'] = store.uploads.length === 1 && store.uploads[0].got === store.uploads[0].size;
  checks['fast: the focus is on Copy link'] = await page.evaluate(() => document.activeElement?.textContent?.startsWith('Copy link'));
  // Kept in the book first: only the book knows how to stop the link.
  for (const end = Date.now() + 5_000; Date.now() < end && !(await stored(page, 'books', BOOK)).share;) await wait(100);
  await home(page).click();
  await wait(500);
  await page.goto('about:blank');
  await wait(1_000);
  checks['fast: leaving a finished share takes nothing back'] = !front.asked.includes(LINK);
});

await scene('slow', 'slow', async ({ page, store, front }) => {
  await startShare(page, front);
  await line(page).waitFor();
  checks['slow: the focus is on the progress'] = await line(page).evaluate((el) => el.contains(document.activeElement));
  await page.waitForFunction(() => /[2-9]\d of 100/.test(document.body.innerText), null, { timeout: 30_000 });
  const [shows, real] = [await number(page), (store.uploads[0].got / store.uploads[0].size) * 100];
  info['slow: the number and what the store has'] = [shows, Math.round(real)];
  checks['slow: the number is near what the store has'] = Math.abs(shows - real) < 20;
  await pictures(page, 'share');
  const list = await numbers(page);
  info['slow: numbers seen'] = list.length;
  checks['slow: the number only grows, and stays below 100'] = list.length > 3 && list.every((n, i) => n < 100 && (i === 0 || n > list[i - 1]));
  checks['slow: the link is there'] = await shared(page);
  checks['slow: one upload'] = store.uploads.length === 1;
});

await scene('still', 'still', async ({ page, store, front }) => {
  await startShare(page, front);
  await page.waitForFunction(() => /\d of 100/.test(document.body.innerText), null, { timeout: 15_000 });
  const top = () => page.getByRole('progressbar').evaluate((el) => el.getBoundingClientRect().top + scrollY);
  const before = await top();
  checks['still: says that the connection is slow'] = await seen(page.getByRole('status').getByText(SLOW), 20_000);
  checks['still: the line stays where it is'] = (await top()) === before;
  await pictures(page, 'share-still');
  checks['still: the link is there in the end'] = await shared(page);
  checks['still: one upload'] = store.uploads.length === 1;
});

await scene('http1', 'http1', async ({ page, store, front }) => {
  const began = Date.now();
  await startShare(page, front);
  await line(page).waitFor();
  checks['http1: no number'] = Number.isNaN(await number(page));
  checks['http1: the link is there'] = await shared(page);
  info['http1: seconds'] = Math.round((Date.now() - began) / 100) / 10;
  checks['http1: the file is there, whole'] = store.uploads.length === 1 && store.uploads[0].done && store.uploads[0].got === store.uploads[0].size;
});

const WAYS = {
  'Cancel by keyboard': async (page) => { await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); },
  'a link in the app': (page) => home(page).click(),
  'another address': (page) => page.goto('about:blank'),
  'a reload': (page) => page.reload(),
  'closing the tab': (page) => page.close({ runBeforeUnload: true }),
};
for (const [way, go] of Object.entries(WAYS)) {
  await scene(way, 'slow', async ({ page, store, front }) => {
    await startShare(page, front);
    await page.waitForFunction(() => /\d of 100/.test(document.body.innerText), null, { timeout: 15_000 });
    await go(page);
    await wait(1_500);
    const { got } = store.uploads[0];
    await wait(1_000);
    checks[`${way}: the link is taken back once`] = front.asked.filter((a) => a === LINK).length === 1;
    checks[`${way}: the upload has ended`] = store.uploads.length === 1 && !store.uploads[0].done && store.uploads[0].got === got;
    if (way !== 'Cancel by keyboard') return;
    checks['Cancel: says so'] = await seen(page.getByText('The upload was stopped, so no link was made.'), 2_000);
    checks['Cancel: the focus is on the button that shares'] = await page.evaluate(() => document.activeElement?.textContent === 'Share with family');
  }, { rate: 100_000 });
}

await scene('no network', 'slow', async ({ page, store, front }) => {
  await startShare(page, front);
  await page.waitForFunction(() => /\d of 100/.test(document.body.innerText), null, { timeout: 15_000 });
  await page.context().setOffline(true);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  checks['no network: Cancel says so'] = await seen(page.getByText('The upload was stopped, so no link was made.'), 2_000);
  await wait(1_000);
  checks['no network: the link is still online'] = !front.asked.includes(LINK);
  await page.reload().catch(() => {}); // the browser shows its own page now
  await page.context().setOffline(false);
  await page.goto(`${front.url}/book/${BOOK}/share`);
  for (const end = Date.now() + 60_000; Date.now() < end && !front.asked.includes(LINK);) await wait(250);
  await wait(1_000);
  checks['no network: a later visit takes the link back once'] = front.asked.filter((a) => a === LINK).length === 1;
  checks['no network: nothing was uploaded'] = store.uploads.every((u) => !u.done);
}, { rate: 100_000 });

await scene('upload', 'slow', async ({ page, store, front }) => {
  await page.goto(`${front.url}/upload`);
  if (await seen(page.getByRole('button', { name: 'Continue', exact: true }), 2_000)) await acceptTerms(page);
  await page.getByLabel(/Signed video/).setInputFiles({ name: 'story.webm', mimeType: 'video/webm', buffer: await makeTestClip(12) });
  await page.getByRole('button', { name: 'Translate this video' }).click();
  checks['upload: says how far it is'] = await seen(page.getByText(/^Uploading your video\. +\d+ of 100 percent\.$/), 15_000);
  await page.waitForFunction(() => /[2-9]\d of 100/.test(document.body.innerText), null, { timeout: 30_000 });
  await pictures(page, 'upload');
  checks['upload: then it translates'] = await seen(page.getByRole('listitem').filter({ hasText: 'Translating… this can take a few minutes.' }), 60_000);
  checks['upload: whole'] = store.uploads.length === 1 && store.uploads[0].got === store.uploads[0].size;
  checks['upload: the focus stays on Cancel'] = await page.evaluate(() => document.activeElement?.textContent === 'Cancel');
  await page.keyboard.press('Enter');
  checks['upload: Cancel ends it'] = await seen(page.getByText('Translation was stopped.'), 5_000);
  checks['upload: after Cancel the focus is on the button that tries again'] = await page.evaluate(() => document.activeElement?.textContent?.trim() === 'Translate this video');
});

console.log(JSON.stringify({ scenario: 'MOCKED upload progress', checks, info }, null, 2));
process.exit(Object.values(checks).every((v) => v === true) ? 0 : 1);
