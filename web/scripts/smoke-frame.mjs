// MOCKED smoke: a seeded book with FIXTURE sentences (not IRIS output). It goes from step to step with the buttons, with Back and with
// Forward, and looks at what a person sees on the way: the frame stays, nothing is loaded again, no word is lost.
// No Sign-Speak API calls, no Blob calls, no credit cost. Requires a running server and ffmpeg on the PATH. Prints check results only.
import { chromium } from 'playwright';
import { seedBook, stored, waitStored } from './lib/seed.mjs';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';
const STEPS = ['check', 'review', 'write', 'share', ''];
const NAME = { check: 'Check', review: 'Review', write: 'Write', share: 'Share' };
const DESK = { check: 'student', review: 'teacher', write: 'student', share: 'family', '': 'student' };
const PAGES = [{ approved: true, authorCheck: 'yes', authorSaw: 'On Saturday, I visited my grandmother.' }, {}, {}];
const WORDS = 'My grandmother has a big garden.';

const results = {};
const browser = await chromium.launch();

/** Runs in the page before the app. Writes down every loading line, every place of the bar and every step that did not fit its screen. */
const watch = () => {
  const seen = { loading: 0, bar: [], frames: 0, reads: 0 };
  window.__seen = seen;
  const getAll = IDBObjectStore.prototype.get;
  IDBObjectStore.prototype.get = function get(...args) {
    if (this.name === 'videos') seen.reads++;
    return getAll.apply(this, args);
  };
  const look = () => {
    if (document.body?.innerText.includes('Opening your book…')) seen.loading++;
    const bar = document.querySelector('[data-bar]')?.getBoundingClientRect();
    if (bar) seen.bar.push(bar.top + scrollY, bar.height);
    seen.frames++;
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
};

async function open({ size = { width: 1366, height: 633 }, pages = PAGES, at = 'check', ...options } = {}) {
  const context = await browser.newContext({ viewport: size, ...options });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await seedBook(page, { baseUrl: BASE_URL, pages });
  await page.addInitScript(watch);
  await page.goto(`${BASE_URL}/book/mocked-book/${at}`);
  await page.locator('h1').waitFor();
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    document.querySelector('main').kept = true;
    Object.assign(window.__seen, { loading: 0, bar: [], reads: 0 });
  });
  return { context, page, errors };
}

/** Waits for a step, and says whether everything on the screen belongs to it. */
async function arrived(page, step) {
  await page.waitForURL((url) => url.pathname === `/book/mocked-book${step && `/${step}`}`);
  await page.waitForTimeout(350);
  return page.evaluate(({ desk, name }) => {
    const main = document.querySelector('main');
    const open = document.querySelector('[aria-current="step"]');
    return document.querySelectorAll('main').length === 1 && main.kept === true && main.dataset.desk === desk
      && (name ? open?.textContent.includes(name) === true : !open)
      && document.activeElement === main.querySelector('h1');
  }, { desk: DESK[step], name: NAME[step] });
}

const steady = (page) => page.evaluate(() => {
  const { loading, bar, reads, frames } = window.__seen;
  const range = (all) => Math.max(...all) - Math.min(...all);
  return frames > 10 && loading === 0 && reads === 0 && range(bar.filter((_, i) => i % 2 === 0)) === 0 && range(bar.filter((_, i) => i % 2)) === 0;
});
const toStep = (page, step) => page.locator(`nav[aria-label="Steps"] a[href$="/${step}"]`).click();
const onward = (page) => page.locator('[data-next] a').last().click();

try {
  for (const [name, options] of Object.entries({
    laptop: {}, phone: { size: { width: 390, height: 664 } }, still: { reducedMotion: 'reduce' },
  })) {
    const { context, page, errors } = await open(options);
    const went = [];
    for (const step of STEPS.slice(1, 4)) { await toStep(page, step); went.push(await arrived(page, step)); }
    for (const step of ['write', 'review', 'check']) { await page.goBack(); went.push(await arrived(page, step)); }
    await page.goForward();
    went.push(await arrived(page, 'review'));
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    await onward(page);
    went.push(await arrived(page, 'write'), await page.evaluate(() => document.querySelector('h1').getBoundingClientRect().top >= 0));
    results[`${name}: every step is whole, with the focus on its heading`] = went.every(Boolean) || went;
    results[`${name}: nothing is loaded again and the bar stands still`] = await steady(page) || await page.evaluate(() => ({ ...window.__seen, bar: [...new Set(window.__seen.bar)] }));
    results[`${name}: no error`] = errors.length === 0 || errors;
    await context.close();
  }

  { // Typed, and gone at once
    const { context, page } = await open({ at: 'write' });
    await page.locator('textarea').first().fill(WORDS);
    await onward(page);
    await arrived(page, 'share');
    results['typed words are kept by a fast Next'] = !!await waitStored(page, 'pages', 'mocked-book-p1', { myEnglish: WORDS }).catch(() => null);
    await toStep(page, 'write');
    await arrived(page, 'write');
    results['typed words are there on the way back'] = await page.locator('textarea').first().inputValue() === WORDS;
    await context.close();
  }

  { // Another tab changes the book, and then deletes it
    const { context, page } = await open({ at: 'review' });
    const other = await context.newPage();
    await other.goto(`${BASE_URL}/book/mocked-book/write`);
    await other.locator('textarea').first().fill(WORDS);
    await waitStored(other, 'pages', 'mocked-book-p1', { myEnglish: WORDS });
    await toStep(page, 'write');
    await arrived(page, 'write');
    results['the next step shows what another tab wrote'] = await page.locator('textarea').first().inputValue() === WORDS;
    await other.evaluate(async () => {
      const db = await new Promise((resolve) => { const q = indexedDB.open('signstory'); q.onsuccess = () => resolve(q.result); });
      const tx = db.transaction(['books'], 'readwrite');
      tx.objectStore('books').delete('mocked-book');
      await new Promise((resolve) => { tx.oncomplete = resolve; });
      new BroadcastChannel('signstory').postMessage('mocked-book');
    });
    await page.getByText('This book is not on this device.').waitFor();
    results['a deleted book is gone, with one way home'] = await page.getByRole('link', { name: 'Your books' }).count() === 1
      && await page.locator('h1, nav[aria-label="Steps"]').count() === 0 && !await stored(page, 'books', 'mocked-book');
    await context.close();
  }

  { // Back to a page of the open book: the browser goes to "#page-2" by itself
    const { context, page } = await open({ at: '#page-2' });
    await toStep(page, 'review');
    await arrived(page, 'review');
    await page.goBack();
    results['Back to a page of the book: that page, with the focus on the heading'] = await arrived(page, '')
      && await page.evaluate(() => location.hash === '#page-2' && !!document.getElementById('page-2'));
    await context.close();
  }

  { // The line breaks: every step is already here
    const { context, page } = await open();
    await page.waitForTimeout(1000); // the steps come in the background
    await context.setOffline(true);
    const went = [];
    for (const step of ['review', 'write', 'share', 'check']) { await toStep(page, step); went.push(await arrived(page, step)); }
    results['every step opens without a line'] = went.every(Boolean) || went;
    await context.close();
  }

  { // By keyboard
    const { context, page } = await open();
    const link = page.locator('nav[aria-label="Steps"] a[href$="/review"]');
    await link.focus();
    await page.keyboard.press('Enter');
    const there = await arrived(page, 'review');
    await page.keyboard.press('Tab');
    results['by keyboard: Enter goes on, and Tab goes into the new sheet'] = there
      && await page.evaluate(() => document.activeElement !== document.body && !document.activeElement.closest('nav, [data-bar]'));
    await context.close();
  }
} finally {
  await browser.close();
}

console.log(JSON.stringify(results, null, 2));
if (Object.values(results).some((r) => r !== true)) process.exit(1);
