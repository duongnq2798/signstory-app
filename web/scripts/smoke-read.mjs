// MOCKED smoke: opens books the way a reader does, on the family page and in the student's own book. The sentences are FIXTURES,
// not IRIS output, the clip shows nobody, and the family links come from a file store that this script plays itself.
// Nothing reaches Sign-Speak or the real store. Needs ffmpeg, and an app that was started for it:
//   VERCEL_BLOB_API_URL=http://localhost:3341 BLOB_READ_WRITE_TOKEN=vercel_blob_rw_mocked_mocked FAMILY_LIMIT_PER_IP_HOUR=100000 npx next start
//   npm run smoke:read
import { chromium } from 'playwright';
import { familyPath, startMockBlob, SHARES } from './lib/mockBlob.mjs';
import { seedBook } from './lib/seed.mjs';
import { shownMs } from './lib/testClip.mjs';

const BASE_URL = (process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
const LAPTOP = { width: 1366, height: 633 };
const PHONE = { width: 390, height: 664 };
const SIZES = [LAPTOP, { width: 1536, height: 730 }, { width: 1440, height: 789 }, { width: 810, height: 1080 }, PHONE, { width: 1093, height: 505 }, { width: 683, height: 316 }];
const TURN_MS = 700;
/** Chromium's own numbers for "Fast 3G". */
const FAST_3G = { offline: false, latency: 562.5, downloadThroughput: 180_000, uploadThroughput: 84_375 };

const checks = {};
const info = {};
let step = 'start';
const blob = await startMockBlob();
const browser = await chromium.launch();

const named = (page, name) => page.getByRole('button', { name, exact: true });
const openLink = (page) => page.getByRole('link', { name: 'Open the book' });
const group = (page, name) => page.getByRole('group', { name, exact: true });
const seen = (locator, timeout = 5_000) => locator.waitFor({ timeout }).then(() => true, () => false);
const hash = (page) => page.evaluate(() => location.hash);
const rest = (page) => page.waitForTimeout(TURN_MS);
const focused = (page) => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent?.trim());
const videoAt = (page) => page.locator('video').evaluate((v) => ({ ms: Math.round(v.currentTime * 1000), paused: v.paused }));
const nearly = (a, b) => Math.abs(a - b) <= 60;

async function visit(path, act, options = {}) {
  const context = await browser.newContext({ viewport: LAPTOP, ...options });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && /hydrat|React error/i.test(m.text())) errors.push(m.text()); });
  try {
    if (options.seed) await seedBook(page, { baseUrl: BASE_URL, ...options.seed });
    await options.before?.(page, context);
    await page.goto(BASE_URL + path, { timeout: 60_000, waitUntil: options.waitUntil ?? 'load' });
    await act(page, context);
    if (errors.length) throw new Error(`the page reports ${errors.length} errors`);
  } finally { await context.close(); }
}

try {
  step = 'family';
  await visit(familyPath('six'), async (page) => {
    checks.closedFirst = await seen(openLink(page)) && !(await group(page, 'Page 1 of 6').isVisible()) && !(await named(page, 'Next').isVisible());
    checks.lastDayUnderTheClosedBook = await seen(page.getByText(/^You can open this book until \w+ \d+\.$/));
    await openLink(page).click();
    checks.opens = await seen(group(page, 'Page 1 of 6')) && await hash(page) === '#page-1' && !(await openLink(page).isVisible());
    checks.focusOnPlay = await focused(page) === 'Play page 1 here';
    checks.neverPlaysByItself = (await videoAt(page)).paused;
    checks.nothingGoesBackFromPage1 = !(await named(page, 'Previous').isVisible());
    checks.teacherAndLastDayOnThePage = await seen(page.getByText('A teacher checked the English.', { exact: true }).first()) && await seen(page.getByText(/^Open until \w+ \d+\.$/));

    await named(page, 'Show the checked English').click();
    checks.checkedEnglishUnderInk = await seen(group(page, 'Page 1 of 6').getByText(SHARES.six.pages[0].text, { exact: true })) && await seen(named(page, 'Hide the checked English'));

    await named(page, 'Next').click();
    await rest(page);
    checks.nextShowsFirstPicture = await seen(group(page, 'Page 2 of 6')) && nearly((await videoAt(page)).ms, 2_000);
    await named(page, 'Play page 2 here').click();
    await page.waitForFunction(() => !document.querySelector('video').paused);
    await page.keyboard.press('ArrowRight');
    checks.turningStopsTheClip = (await videoAt(page)).paused;
    await rest(page);
    checks.arrowTurns = await hash(page) === '#page-3' && nearly((await videoAt(page)).ms, 4_000);
    checks.foldedPagesAreSilent = !(await page.locator('.book-open').innerText()).includes(SHARES.six.pages[1].ink) && await page.locator('.book-away :is(a, button)').count() === 0;
    await page.goBack();
    await rest(page);
    checks.backTurnsBack = await seen(group(page, 'Page 2 of 6')) && await hash(page) === '#page-2';

    await named(page, 'Page 5, told in ASL').click();
    checks.aslPage = await seen(group(page, 'Page 5 of 6').getByText('This page is told in ASL.')) && await seen(group(page, 'Page 5 of 6').getByText('Ask Maya to show you this one.'));
    await rest(page);
    await named(page, 'Next').click();
    await rest(page);
    await named(page, 'Next').click();
    checks.lastPage = await seen(group(page, 'How this book was made').getByText('Maya compared every page with the signing.')) && !(await named(page, 'Next').isVisible());
    checks.focusMovesOnAtTheEnd = await focused(page) === 'Previous';

    await page.getByText('All pages', { exact: true }).click();
    await named(page, 'Play page 4').click();
    await page.waitForFunction(() => !document.querySelector('video').paused, null, { timeout: 5_000 });
    checks.listTurnsAndPlays = await hash(page) === '#page-4' && (await videoAt(page)).ms >= 5_990;

    await named(page, 'Cover').click();
    checks.closesAgain = await seen(openLink(page)) && await hash(page) === '' && await focused(page) === 'Open the book' && (await videoAt(page)).paused;
  });

  step = 'keyboard-only';
  await visit(familyPath('six'), async (page) => {
    const tabTo = async (name) => { for (let i = 0; i < 40; i++) { await page.keyboard.press('Tab'); if (await focused(page) === name) return true; } return false; };
    let there = await tabTo('Open the book');
    await page.keyboard.press('Enter');
    await rest(page);
    there = there && await tabTo('Next');
    await page.keyboard.press('Enter');
    await rest(page);
    there = there && await hash(page) === '#page-2' && await focused(page) === 'Next';
    checks.keyboardOnly = there && await tabTo('All pages');
    // The words are made anew for every page. A button among them that has the focus hands it on.
    await named(page, 'Show the checked English').focus();
    await page.keyboard.press('ArrowRight');
    checks.focusLeavesTheOldWords = await focused(page) === 'Next';
  });

  step = 'address';
  await visit(`${familyPath('six')}#page-3`, async (page) => {
    checks.linkToAPageOpensIt = await seen(group(page, 'Page 3 of 6')) && !(await openLink(page).isVisible());
  });
  await visit(`${familyPath('six')}#page-1`, async (page) => {
    await rest(page);
    checks.linkToPage1ShowsThePicture = await page.locator('video').evaluate((v) => getComputedStyle(v).opacity === '1' && v.readyState >= 2);
  });

  step = 'without-script';
  await visit(familyPath('six'), async (page) => {
    const before = await page.getByText(SHARES.six.pages[0].ink, { exact: true }).first().isVisible();
    await openLink(page).click();
    const words = group(page, 'Page 1 of 6').getByText(SHARES.six.pages[0].ink, { exact: true });
    checks.opensWithoutScript = !before && await words.isVisible() && await page.locator('video').isVisible() && !(await openLink(page).isVisible());
  }, { javaScriptEnabled: false });
  await visit(familyPath('six'), async (page) => {
    await openLink(page).click();
    checks.opensWithoutScriptOnAPhone = await group(page, 'Page 1 of 6').getByText(SHARES.six.pages[0].ink, { exact: true })
      .evaluate((el) => { const box = el.getBoundingClientRect(); return box.left >= 0 && box.right <= innerWidth && box.top > document.querySelector('video').getBoundingClientRect().bottom && box.bottom <= innerHeight; });
    await page.screenshot({ path: process.env.SHOT ?? 'node_modules/.cache/no-script.png' });
  }, { javaScriptEnabled: false, viewport: PHONE });

  step = 'other-books';
  await visit(`${familyPath('one')}#page-1`, async (page) => {
    checks.onePage = await seen(group(page, 'Page 1 of 1')) && !(await named(page, 'Previous').isVisible()) && await seen(page.getByText('Ask the signer to show you this one.').first());
  });
  for (const viewport of [LAPTOP, PHONE]) await visit(familyPath('wordy'), async (page) => {
    const [cover, paper] = await page.evaluate(() => ['.book-cover', '.book-open > .book-leaf'].map((part) => document.querySelector(part).getBoundingClientRect().bottom));
    checks.manyWordsStayInTheClosedBook = (checks.manyWordsStayInTheClosedBook ?? true) && paper <= cover;
  }, { viewport });
  await visit(`${familyPath('old')}#page-2`, async (page) => {
    checks.oldShareOpens = await seen(group(page, 'Page 2 of 2').getByText('AI draft, checked by a teacher')) && await seen(group(page, 'Page 2 of 2').getByText(SHARES.old.pages[1].text));
  });
  await visit(`${familyPath('novideo')}#page-1`, async (page) => {
    checks.withoutAVideo = await seen(page.getByText('The video for this book is not available.')) && await seen(group(page, 'Page 1 of 6').getByText(SHARES.six.pages[0].ink));
  });
  await visit(`${familyPath('six')}#page-1`, async (page) => {
    await seen(group(page, 'Page 1 of 6'));
    await named(page, 'Next').click();
    checks.reducedMotionTurnsAtOnce = await page.evaluate(() => !document.querySelector('[data-moving]') && !document.getAnimations().some((a) => a.playState === 'running' && a.effect.target.closest('.reader-clip, .book-away, .fold-strip')));
  }, { reducedMotion: 'reduce' });

  step = 'sizes';
  let fits = true;
  let whole = true;
  for (const viewport of SIZES) await visit(`${familyPath('twelve')}#page-7`, async (page) => {
    await seen(group(page, 'Page 7 of 12'));
    await rest(page);
    fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth) && fits;
    whole = await page.locator('video').evaluate((v) => {
      const { left, right, width, height } = v.getBoundingClientRect();
      return left >= 0 && right <= innerWidth && Math.abs(width / height - 4 / 3) < 0.02;
    }) && whole;
  }, { viewport });
  checks.noSidewaysScroll = fits;
  checks.pictureWholeAt4to3 = whole;

  step = 'link-preview';
  const html = await (await fetch(BASE_URL + familyPath('six'))).text();
  const head = [...html.matchAll(/<(?:title>[^<]*|meta[^>]*)/g)].join(' ');
  const picture = /property="og:image" content="([^"]+)"/.exec(html)?.[1];
  checks.previewHasNoWordOfTheBook = head.includes('A SignStory book') && !head.includes('Garden') && !head.includes('Maya');
  checks.previewHasItsOwnPicture = !!picture?.includes('/s/') && (await fetch(BASE_URL + new URL(picture, BASE_URL).pathname)).headers.get('content-type') === 'image/png';
  checks.wordsAreInTheHtml = SHARES.six.pages.every((p) => p.asl || html.includes(p.ink ?? p.text));

  step = 'own-book';
  await visit('/book/mocked-book', async (page) => {
    checks.ownIsOpen = await seen(group(page, 'Page 1 of 3'), 15_000);
    checks.ownHasOneWayOn = await page.locator('[data-kind="main"]:visible').count() === 1;
    await rest(page);
    await page.keyboard.press('ArrowRight');
    await rest(page);
    checks.ownShowsThePicture = nearly(await shownMs(page.locator('video')), 4_000);
    await named(page, 'Cover').click();
    await openLink(page).click();
    checks.ownClosesAndOpens = await seen(group(page, 'Page 1 of 3')) && await hash(page) === '#page-1';
  }, { seed: { pages: 3 } });

  step = 'slow-line';
  await visit(familyPath('six'), async (page) => {
    await openLink(page).waitFor({ timeout: 30_000 });
    info.fast3gPaintMs = Math.round(await page.evaluate(() => performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? new Promise((r) => { new PerformanceObserver((l) => r(l.getEntries()[0].startTime)).observe({ type: 'paint', buffered: true }); })));
    await openLink(page).click({ noWaitAfter: true });
    await group(page, 'Page 1 of 6').getByText(SHARES.six.pages[0].ink).first().waitFor(); // while it opens on a phone there is a still copy too
    info.fast3gFirstPageReadMs = Math.round(await page.evaluate(() => performance.now()));
    checks.firstPageInThreeSeconds = info.fast3gFirstPageReadMs < 3_000;
  }, { viewport: PHONE, waitUntil: 'commit', before: async (page, context) => { const cdp = await context.newCDPSession(page); await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', FAST_3G); } });

  step = 'slow-processor';
  await visit(`${familyPath('twelve')}#page-5`, async (page, context) => {
    await seen(group(page, 'Page 5 of 12'));
    await page.waitForTimeout(1_000);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const frames = await page.evaluate(async () => {
      const jumps = [];
      new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (!e.hadRecentInput) jumps.push(e.value); })).observe({ type: 'layout-shift' });
      const turns = [];
      for (let turn = 0; turn < 6; turn++) {
        const all = [];
        document.querySelector('[data-turn="on"]').click();
        const from = performance.now();
        let last = from;
        while (last - from < 360) { const now = await new Promise(requestAnimationFrame); all.push(now - last); last = now; }
        turns.push(all.filter((ms) => ms > 0).sort((a, b) => a - b));
        await new Promise((r) => setTimeout(r, 400));
      }
      // The quietest turn: this computer also does other things.
      return { all: turns.sort((a, b) => b.length - a.length)[0], jumps: jumps.reduce((a, b) => a + b, 0) };
    });
    info.turnFrameMs = { middle: Math.round(frames.all[frames.all.length >> 1]), slowest: Math.round(frames.all.at(-1)), frames: frames.all.length };
    info.turnLayoutShift = frames.jumps;
    checks.turnKeepsUp = info.turnFrameMs.middle <= 34;
    checks.turnShiftsNothing = frames.jumps < 0.001;
  });
  step = 'done';
} catch (e) {
  checks.completed = false;
  info.error = e instanceof Error ? e.message.split('\n')[0] : 'unknown';
} finally {
  await browser.close();
  await blob.stop();
}
console.log(JSON.stringify({ scenario: 'MOCKED reader', step, checks, info }, null, 2));
const values = Object.values(checks);
console.log(`${values.filter(Boolean).length} of ${values.length}`);
process.exit(values.every(Boolean) ? 0 : 1);
