// The way of a visitor who has no camera, no key and no book: open the page, play, write a sentence in ink, turn the pages, see the family page.
// With the keyboard only. The browser is real, and nothing is mocked: the sample book is a saved run and calls no API.
//   BASE_URL=http://localhost:3000 npm run smoke:home
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE_URL = (process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
const MINE = 'Rocky ran off on Saturday.';
const browser = await chromium.launch();
const problems = [];
const calls = [];

async function open(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 633 }, ...options });
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('request', (r) => calls.push(r.url()));
  return { context, page };
}
const video = (page) => page.evaluate(() => { const v = document.querySelector('.book-open video'); return { paused: v.paused, at: v.currentTime, opacity: getComputedStyle(v).opacity }; });
const clips = () => calls.filter((url) => url.endsWith('.mp4')).length;

try {
  const { page } = await open();
  await page.goto(BASE_URL, { waitUntil: 'networkidle' });
  const focused = () => page.evaluate(() => { const el = document.activeElement; return el === document.body ? 'BODY' : (el.getAttribute('aria-label') ?? el.textContent).trim() || el.nodeName; });
  /** Tab until this has the focus. It must come within a few presses, and in the order of the page. */
  const tabTo = async (name) => {
    const seen = [];
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press('Tab');
      seen.push(await focused());
      if (seen.at(-1).startsWith(name)) return seen;
    }
    throw new Error(`Tab never reached "${name}": ${seen.join(' | ')}`);
  };

  assert.equal(clips(), 0, 'the clip is not loaded before Play');
  console.log('order:', (await tabTo('Play page 1')).join(' | '));
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('.book-open video').currentTime > 0.5);
  assert.ok(clips() > 0);
  await page.waitForFunction(() => document.querySelector('.book-open video').paused);
  assert.ok((await video(page)).at < 5, 'Play stops at the end of page 1');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !document.querySelector('.book-open video').paused);

  await tabTo('My dog');
  await page.keyboard.press('Control+A');
  await page.keyboard.type(MINE);
  await tabTo('Write it in my book');
  await page.keyboard.press('Enter');
  assert.equal((await video(page)).paused, true, 'the clip pauses when the pen writes');
  await page.locator('.sample-book .ink', { hasText: MINE }).waitFor();
  assert.match(await focused(), /Back to pencil/, 'the focus stays on the button');
  await page.getByText("You wrote this page. The AI's words are gone from it.").waitFor();

  const field = page.locator('.sample-field');
  await field.fill('Half a sen');
  await tabTo('Next');
  for (const n of [2, 3, 4]) {
    await page.keyboard.press('Enter');
    await page.getByRole('group', { name: `Page ${n} of 5` }).waitFor();
  }
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'How this book was made' }).waitFor();
  assert.equal(await focused(), 'Previous', 'the focus does not fall away with "Next"');
  assert.ok((await page.locator('.book-row').boundingBox()).y + 52 <= 633, 'the page numbers are in the window on the last page too');

  await page.reload({ waitUntil: 'networkidle' });
  await page.locator('.sample-book .ink', { hasText: MINE }).waitFor();
  assert.equal(await field.inputValue(), 'Half a sen', 'words that are not in the book yet survive a page turn and a reload');
  await tabTo('See what the family sees');
  await page.keyboard.press('Enter');
  await page.waitForURL('**/s/sample');
  await page.getByRole('link', { name: 'Open the book' }).waitFor();
  await tabTo('Open the book');
  await page.keyboard.press('Enter');
  await page.locator('.book-open .ink', { hasText: MINE }).waitFor();
  await page.getByText('Your page, in ink').filter({ visible: true }).first().waitFor();
  assert.equal(await page.evaluate(() => !!document.activeElement.closest('.reader-clip')), true, 'the focus goes to the clip of page 1');
  await page.waitForTimeout(500);
  assert.equal((await video(page)).opacity, '1', 'the still of page 1 stands there before the video is loaded');
  assert.equal(await page.getByText(/teacher/i).filter({ visible: true }).count(), 0, 'nobody is told that a teacher checked our sample');
  console.log('REAL: play, write, turn, reload and the family page work with the keyboard only');

  const blocked = await open();
  await blocked.page.addInitScript(() => {
    const no = () => { throw new DOMException('blocked', 'SecurityError'); };
    Object.defineProperty(window, 'localStorage', { get: no });
    Object.defineProperty(window, 'indexedDB', { get: no });
  });
  await blocked.page.goto(BASE_URL, { waitUntil: 'networkidle' });
  await blocked.page.getByRole('button', { name: 'Write it in my book' }).click();
  await blocked.page.getByRole('button', { name: 'Back to pencil' }).waitFor();
  await blocked.page.getByText('We could not open your saved books on this device.').waitFor();
  console.log('REAL: a browser that blocks storage can still write');

  const slow = await open();
  await slow.page.route('**/_next/static/**/*.js', async (route) => { await new Promise((done) => setTimeout(done, 1500)); await route.continue(); });
  await slow.page.goto(BASE_URL, { waitUntil: 'commit' });
  await slow.page.locator('.sample-field').fill('Typed very early.');
  await slow.page.waitForLoadState('networkidle');
  await slow.page.getByRole('button', { name: 'Write it in my book' }).click();
  await slow.page.locator('.sample-book .ink', { hasText: 'Typed very early.' }).waitFor();
  console.log('REAL: words typed before the scripts are there are kept');

  const still = await open({ javaScriptEnabled: false });
  await still.page.goto(BASE_URL);
  assert.ok(await still.page.getByText('Your turn. Example sentence. You can change it.').isVisible());
  console.log('REAL: the page can be read without any script');

  assert.deepEqual(problems, []);
  assert.deepEqual(calls.filter((url) => url.includes('/api/') || !url.startsWith(BASE_URL)), [], 'nothing calls an API or another site');
  console.log('OK');
} finally {
  await browser.close();
}
