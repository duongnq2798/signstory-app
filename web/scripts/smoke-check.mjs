// MOCKED smoke of /book/[id]/check and of the end of /upload: FIXTURE sentences, a synthetic clip, mocked upload and translate routes.
// No Sign-Speak API calls, no Blob calls, no credit cost.
// Requires a running server (BASE_URL) and ffmpeg. SCENARIO=onePage runs one scenario; the names are the keys of SCENARIOS below.
import { chromium } from 'playwright';
import { mockLiveService } from './lib/mockLive.mjs';
import { FIXTURE, seedBook, stored, waitStored } from './lib/seed.mjs';
import { makeTestClip, shownMs } from './lib/testClip.mjs';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';
const CONSENT_VERSION = '2024-04-09';
const BOOK = 'mocked-book';
const QUESTION = 'Is this what you signed?';
const PICK = 'Which one did you sign?';
const DONE = 'Now a teacher checks the English, on this device.';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const seen = (locator, timeout = 10_000) => locator.waitFor({ timeout }).then(() => true, () => false);
const until = async (condition, timeout = 10_000) => {
  for (const end = Date.now() + timeout; Date.now() < end; await sleep(50)) if (await condition()) return true;
  return false;
};
const button = (page, name) => page.getByRole('button', { name, exact: true }).filter({ visible: true });
const says = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true });
const pageId = (n) => `${BOOK}-p${n}`;
const row = (page, n) => page.locator(`[data-page="${pageId(n)}"]`);
const isOpen = (page, n) => until(() => row(page, n).locator('> [data-open]').count().then((c) => c === 1));
const folded = (page, n) => row(page, n).locator('.row-line').innerText().then((t) => t.replace(/\s+/g, ' '));
const next = (page) => page.getByRole('link', { name: 'Next: teacher review' });
const kindOfNext = (page) => next(page).getAttribute('data-kind');
const focusIsOn = (locator) => until(() => locator.evaluate((el) => el === document.activeElement));
/** A press in the first moment after a page has opened counts for nothing. */
const settle = () => sleep(700);
/** A sentence of the second reading, in the middle of the piece that seedBook gives a page. */
const reads = (n, count, text, seconds = 12) => {
  const each = (seconds * 1000) / count;
  return { id: `again-${n}`, startMs: (n - 1) * each + 400, endMs: n * each - 700, text, status: 'final' };
};

async function open(browser, seed, { size = [1366, 633], motion = 'reduce', reading = null } = {}) {
  const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, reducedMotion: motion });
  const live = await mockLiveService(context, BASE_URL);
  live.reading = reading;
  await context.addInitScript((v) => { sessionStorage.setItem('signstory-consent-self', v); }, CONSENT_VERSION);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  if (seed) {
    await seedBook(page, { baseUrl: BASE_URL, ...seed });
    await page.goto(`${BASE_URL}/book/${BOOK}/check`);
    await page.getByRole('heading', { level: 1, name: 'Check your story' }).waitFor({ timeout: 20_000 });
    await settle();
  }
  return { page, live, errors };
}

const SCENARIOS = {
  /** A judge alone with one page: one tap, and the way on is the filled button. */
  async onePage(browser, checks) {
    for (const size of [[1366, 633], [390, 664]]) {
      const at = `At${size[0]}`;
      const { page, errors } = await open(browser, { pages: [{ irisText: 'Hello.' }] }, { size });
      const bottoms = await Promise.all(['Yes, I signed that', 'Not quite', "I'm not sure"].map(async (name) => {
        const box = await button(page, name).boundingBox();
        return box.y + box.height;
      }));
      checks[`answersInView${at}`] = bottoms.every((y) => y <= size[1]);
      checks[`nextIsPlainBefore${at}`] = await kindOfNext(page) === 'plain' && await says(page, '1 page has no answer yet.').isVisible();
      await button(page, 'Yes, I signed that').click();
      checks[`oneTap${at}`] = await seen(says(page, DONE)) && await kindOfNext(page) === 'main'
        && (await folded(page, 1)).includes('You said: Yes, I signed that');
      await waitStored(page, 'pages', pageId(1), { authorCheck: 'yes', authorSaw: 'Hello.' });
      checks[`noError${at}`] = errors.length === 0;
      await page.context().close();
    }
  },

  async everyAnswer(browser, checks) {
    const { page, errors } = await open(browser, { pages: 5 });
    await button(page, 'Yes, I signed that').click();
    checks.nextPageOpens = await isOpen(page, 2) && await focusIsOn(row(page, 2).locator('h2'));
    checks.itsClipPlays = await until(async () => {
      const ms = await shownMs(page.locator('video'));
      return ms > 2_450 && ms < 4_600 && !(await page.locator('video').evaluate((v) => v.paused));
    });
    await settle();
    await button(page, "I'm not sure").click();
    checks.unsureGoesOn = await isOpen(page, 3) && (await folded(page, 2)).includes("You said: I'm not sure");
    await settle();
    await button(page, 'Not quite').click();
    const words = page.getByLabel('Write what you signed');
    checks.notQuiteStays = await seen(words) && await isOpen(page, 3) && await focusIsOn(words);
    await words.fill('We picked tomatoes.');
    await waitStored(page, 'pages', pageId(3), { authorWords: 'We picked tomatoes.', authorCheck: 'no' });
    checks.savedWithoutAPress = true;
    await button(page, 'Save and go on').click();
    checks.wordsGoOn = await isOpen(page, 4) && (await stored(page, 'pages', pageId(3))).approvedText === FIXTURE[2];
    await settle();
    await button(page, 'Not quite').click();
    await button(page, 'This page needs no English').click();
    checks.needsNoEnglish = await isOpen(page, 5) && (await folded(page, 4)).includes('This page is told in ASL.')
      && (await waitStored(page, 'pages', pageId(4), { aslOnly: true })).approvedText === FIXTURE[3];
    await settle();
    await button(page, 'Not quite').click();
    await button(page, 'Go on without writing').click();
    checks.everyPageAnswered = await seen(says(page, DONE)) && await kindOfNext(page) === 'main';
    await page.reload();
    checks.reloadKeepsAll = await seen(says(page, DONE)) && (await folded(page, 3)).includes('You said: Not quite');
    await row(page, 3).getByRole('button', { name: /Change/ }).click();
    checks.changeOpensWithTheWords = await isOpen(page, 3) && await page.getByLabel('Write what you signed').inputValue() === 'We picked tomatoes.'
      && await button(page, 'Not quite').getAttribute('aria-pressed') === 'true';
    checks.noError = errors.length === 0;
  },

  /** First the page folds, then the clip plays: with movement, and with a double click. */
  async order(browser, checks) {
    const { page } = await open(browser, { pages: 4 }, { motion: 'no-preference' });
    await page.evaluate(() => {
      window.log = [];
      const video = document.querySelector('video');
      video.addEventListener('play', () => window.log.push(['play', performance.now()]));
      let last = '';
      const look = () => {
        const now = [...document.querySelectorAll('.strip-page')].map((el) => Math.round(el.getBoundingClientRect().height)).join();
        if (last && now !== last) window.log.push(['moved', performance.now()]);
        last = now;
        requestAnimationFrame(look);
      };
      look();
    });
    await button(page, 'Yes, I signed that').dblclick();
    checks.plays = await until(() => page.evaluate(() => window.log.some(([what]) => what === 'play')));
    await sleep(600);
    const log = await page.evaluate(() => window.log);
    const play = log.find(([what]) => what === 'play')?.[1];
    checks.nothingMovesAfterPlay = log.some(([what]) => what === 'moved') && log.every(([what, at]) => what === 'play' || at <= play);
    checks.aDoubleClickAnswersOnce = await isOpen(page, 2) && (await stored(page, 'pages', pageId(2))).authorCheck === undefined;
  },

  async wholeStory(browser, checks) {
    const { page } = await open(browser, { pages: 3, seconds: 3 });
    const height = () => page.locator('[data-check]').evaluate((el) => el.offsetHeight);
    const before = await height();
    await button(page, 'Play my story').click();
    checks.theEnglishIsHidden = await seen(says(page, 'Your story is playing. The English comes back when it ends.')) && !(await page.locator('ol .pencil').first().isVisible());
    checks.nothingJumps = await height() === before;
    checks.itComesBack = await seen(page.locator('ol .pencil').first());
    await button(page, 'Play my story').click();
    await seen(says(page, 'Your story is playing. The English comes back when it ends.'));
    await button(page, 'Pause the whole story').click();
    checks.alsoWhenItIsPaused = await seen(page.locator('ol .pencil').first(), 1_000);
  },

  /** The second reading comes while page 1 is open, and the person has done nothing yet. */
  async readingComesEarly(browser, checks) {
    const reading = { segments: null };
    const { page, live } = await open(browser, { pages: 5, book: { wantsSecond: true } }, { reading });
    checks.saysItReads = await seen(says(page, 'IRIS 5 is reading your story a second time. You can go on.')) && await until(() => live.jobs === 1);
    const top = () => row(page, 1).evaluate((el) => Math.round(el.getBoundingClientRect().top));
    const before = await top();
    const other = (n) => `Other words ${n}.`;
    reading.segments = [reads(1, 5, other(1)), reads(2, 5, other(2)), reads(3, 5, other(3)), reads(4, 5, other(4)), reads(5, 5, FIXTURE[4])];
    checks.theOpenPageChangesInPlace = await seen(says(page, PICK), 20_000) && await isOpen(page, 1) && await top() === before;
    checks.saysHowMany = await says(page, 'IRIS 5 read your story twice. On 4 pages it wrote something else. You decide.').isVisible();
    await settle();
    await row(page, 1).getByRole('button', { name: FIXTURE[0] }).last().click();
    checks.picksTheFirst = await isOpen(page, 2) && (await folded(page, 1)).includes('You picked this sentence.')
      && (await waitStored(page, 'pages', pageId(1), { pick: 'first', authorCheck: 'yes' })).approvedText === FIXTURE[0];
    await settle();
    await row(page, 2).locator('.row-page').getByRole('button', { name: other(2) }).click();
    checks.picksTheSecond = await isOpen(page, 3) && !!(await waitStored(page, 'pages', pageId(2), { pick: 'second', approvedText: other(2) }));
    await settle();
    await button(page, 'Neither').click();
    checks.neitherAsksForWords = await seen(page.getByLabel('Write what you signed')) && !!(await waitStored(page, 'pages', pageId(3), { pick: 'neither', authorCheck: 'no' }));
    await button(page, 'Go on without writing').click();
    await isOpen(page, 4);
    await settle();
    await button(page, "I'm not sure").click();
    checks.notSureGoesOn = await isOpen(page, 5) && await says(page, QUESTION).isVisible();
  },

  /** It comes while the box of "Not quite" is open: the box and the words that are not saved yet stay. */
  async readingComesWhileWriting(browser, checks) {
    const reading = { segments: null };
    const { page } = await open(browser, { pages: 2, book: { wantsSecond: true } }, { reading });
    await button(page, 'Not quite').click();
    const words = page.getByLabel('Write what you signed');
    await words.pressSequentially('My own', { delay: 20 });
    reading.segments = [reads(1, 2, 'Other words.'), reads(2, 2, FIXTURE[1])];
    for (const end = Date.now() + 15_000; Date.now() < end && !(await says(page, PICK).isVisible());) await words.pressSequentially(' x', { delay: 60 });
    const typed = await words.inputValue();
    checks.boxStays = await says(page, PICK).isVisible() && typed.startsWith('My own x') && await focusIsOn(words);
    await button(page, 'Save and go on').click();
    checks.savedAsNotQuite = await isOpen(page, 2) && !!(await waitStored(page, 'pages', pageId(1), { authorCheck: 'no', authorWords: typed, approvedText: FIXTURE[0] }));
  },

  /** It comes after the last answer. A yes stands and gets a line; "I'm not sure" asks again. The way on does not move. */
  async readingComesLate(browser, checks) {
    const reading = { segments: null };
    const { page } = await open(browser, { pages: 3, book: { wantsSecond: true } }, { reading, size: [390, 664] });
    for (const name of ['Yes, I signed that', "I'm not sure", 'Yes, I signed that']) { await button(page, name).click(); await settle(); }
    await next(page).scrollIntoViewIfNeeded();
    const top = () => next(page).evaluate((el) => Math.round(el.getBoundingClientRect().top));
    const before = await top();
    reading.segments = [reads(1, 3, 'Other words 1.'), reads(2, 3, 'Other words 2.'), reads(3, 3, FIXTURE[2]), { id: 'x', startMs: 60_000, endMs: 61_000, text: 'Too late.', status: 'final' }];
    checks.theYesGetsALine = await until(async () => (await folded(page, 1)).includes('IRIS 5 also wrote: Other words 1.'), 20_000)
      && (await folded(page, 1)).includes('You said: Yes, I signed that');
    checks.theOtherAsks = (await folded(page, 2)).includes(PICK) && await seen(says(page, '1 page has no answer yet.'));
    checks.nothingMoved = Math.abs(await top() - before) <= 2;
    await row(page, 1).locator('.row-line button').click();
    checks.changeShowsBoth = await isOpen(page, 1) && await seen(says(page, PICK));
  },

  async sentenceOnNoPage(browser, checks) {
    const extra = { id: 'extra', startMs: 6_000, endMs: 8_000, text: 'We also saw a cat.', status: 'final' };
    const { page } = await open(browser, { book: { secondReading: [extra] }, pages: [{ startMs: 0, endMs: 3_000 }, { startMs: 9_000, endMs: 11_800 }] });
    checks.saysSo = await seen(says(page, 'IRIS 5 also read a sentence that is not in your book.'));
    await button(page, 'Play it').click();
    checks.playsIt = await until(async () => { const ms = await shownMs(page.locator('video')); return ms > 5_500 && ms < 8_600; });
    await button(page, 'Add it as a page').click();
    checks.asksAboutIt = await seen(says(page, 'IRIS 5 wrote this for your page. Is it what you signed?')) && await page.locator('.strip-page').count() === 3
      && await page.locator('.strip-page').nth(1).locator('> [data-open]').count() === 1;
    await settle();
    await button(page, 'Yes, I signed that').click();
    checks.itIsThePage = await until(async () => (await page.locator('.strip-page').nth(1).innerText()).includes('We also saw a cat.'))
      && !(await says(page, 'IRIS 5 also read a sentence that is not in your book.').isVisible());
  },

  async theRest(browser, checks) {
    const { page } = await open(browser, { pages: [{}, { authorCheck: 'unsure', authorSaw: FIXTURE[1] }, {}, { irisAgain: 'Something else.' }] });
    const rest = button(page, 'The other pages are right');
    checks.notBeforeAllWerePlayed = await rest.count() === 0;
    await button(page, 'Play page 1').click();
    for (const n of [2, 3, 4]) {
      await sleep(400);
      await row(page, n).locator('.row-line button').click();
      await until(async () => (await page.getByRole('button', { name: `Playing page ${n}`, exact: true }).count()) === 1);
    }
    checks.offered = await seen(rest);
    await rest.click();
    for (const n of [1, 3]) await waitStored(page, 'pages', pageId(n), { authorCheck: 'yes' });
    const answers = await Promise.all([1, 2, 3, 4].map(async (n) => (await stored(page, 'pages', pageId(n))).authorCheck));
    checks.onlyForTheOpenOnes = answers.join() === 'yes,unsure,yes,';
    checks.thePickStaysOpen = await isOpen(page, 4) && await says(page, PICK).isVisible();
  },

  /** Nobody is left to ask, so no page opens. A new reading of the whole video has not been played yet. */
  async theRestIsAll(browser, checks) {
    const again = [1, 2, 3].map((n) => reads(n, 3, `New words ${n}.`));
    const { page } = await open(browser, { pages: 3, book: { secondReading: again } });
    const rest = button(page, 'The other pages are right');
    const playAll = async () => {
      await button(page, 'Play page 1').click();
      for (const n of [2, 3]) {
        await sleep(400);
        await page.locator('.strip-page').nth(n - 1).locator('.row-line button').click();
        await until(async () => (await page.getByRole('button', { name: `Playing page ${n}`, exact: true }).count()) === 1);
      }
    };
    await playAll();
    checks.offered = await seen(rest);
    await page.locator('summary').click();
    await button(page, 'Take it for every page').click();
    checks.notForNewPages = await until(async () => (await page.locator('[data-check] ol').innerText()).includes('New words 1.')) && await rest.count() === 0;
    await settle();
    await playAll();
    await rest.click();
    await settle();
    checks.nothingOpensAgain = await page.locator('.strip-page > [data-open]').count() === 0 && await seen(says(page, DONE));
  },

  /** The browser is reloaded before the words are in the database. */
  async reloadInASentence(browser, checks) {
    const { page } = await open(browser, { pages: 3 });
    const words = page.getByLabel('Write what you signed');
    await page.getByLabel('What name goes on the cover?').pressSequentially('Maya');
    await button(page, 'Not quite').click();
    await words.pressSequentially('I went to see my gran');
    await page.reload();
    checks.theWordsAreThere = await until(async () => await isOpen(page, 1) && await words.inputValue().catch(() => '') === 'I went to see my gran');
    checks.theNameToo = await page.getByLabel('What name goes on the cover?').inputValue() === 'Maya';
    await waitStored(page, 'pages', pageId(1), { authorWords: 'I went to see my gran' });
    checks.nothingStaysBehind = await until(() => page.evaluate(() => localStorage.getItem('signstory-typing') === null));
  },

  /** Somebody comes back to a long story on a phone: the question is in view. */
  async comesBack(browser, checks) {
    const { page } = await open(browser, { pages: Array.from({ length: 10 }, (_, i) => (i < 8 ? { authorCheck: 'yes', authorSaw: FIXTURE[i] } : {})) }, { size: [390, 664] });
    const { y, height } = await button(page, 'Yes, I signed that').boundingBox();
    checks.theAnswersAreInView = await isOpen(page, 9) && y > 0 && y + height <= 664;
  },

  async toldInASL(browser, checks) {
    const { page } = await open(browser, { pages: [{}, { aslOnly: true, authorCheck: 'no', authorSaw: FIXTURE[1] }] });
    await row(page, 2).locator('.row-line button').click();
    checks.showsItsEnglish = await isOpen(page, 2) && await row(page, 2).locator('.row-page .pencil').innerText().then((t) => t.includes(FIXTURE[1]));
    await row(page, 1).locator('.row-line button').click();
    checks.toLookChangesNothing = await isOpen(page, 1) && (await folded(page, 2)).includes('This page is told in ASL.')
      && (await stored(page, 'pages', pageId(2))).aslOnly === true;
    await row(page, 2).locator('.row-line button').click();
    await settle();
    await button(page, 'Yes, I signed that').click();
    const now = await waitStored(page, 'pages', pageId(2), { authorCheck: 'yes' });
    checks.aYesTakesTheEnglishBack = now.aslOnly === undefined && now.approvedText === FIXTURE[1];
  },

  async addAPage(browser, checks) {
    const { page } = await open(browser, { pages: [{ startMs: 0, endMs: 3_000 }, { startMs: 8_000, endMs: 11_800 }] });
    const at = (s) => page.locator('video').evaluate((v, t) => new Promise((done) => { v.pause(); v.addEventListener('seeked', () => setTimeout(done, 150), { once: true }); v.currentTime = t; }), s);
    await button(page, 'Something missing? Add a page').click();
    await at(6);
    await button(page, 'Start here').click();
    await at(4);
    await button(page, 'End here').click();
    await button(page, 'Add this page').click();
    checks.endBeforeStartIsRefused = await seen(page.getByRole('alert').getByText('The end must come after the start.')) && await page.locator('.strip-page').count() === 2;
    await at(4);
    await button(page, 'Start here').click();
    await at(6);
    await button(page, 'End here').click();
    await button(page, 'Play this piece').click();
    checks.playsThePiece = await until(async () => { const ms = await shownMs(page.locator('video')); return ms > 4_100 && ms < 6_100; });
    await until(() => page.locator('video').evaluate((v) => v.paused));
    await page.getByLabel('What did you sign here?').fill('A cat came.');
    await button(page, 'Add this page').click();
    const middle = page.locator('.strip-page').nth(1);
    checks.landsInTheMiddle = await until(async () => (await middle.innerText()).includes('A cat came.')) && (await middle.innerText()).includes('You said: Yes, I signed that');
    const added = await stored(page, 'pages', await middle.getAttribute('data-page'));
    checks.hasItsPiece = Math.abs(added.startMs - 4_000) < 60 && Math.abs(added.endMs - 6_000) < 60 && added.byHand === true && added.order === 1;
    await button(page, 'Something missing? Add a page').click();
    await button(page, 'Add this page').click();
    checks.withoutWordsItOpensWithTheBox = await seen(page.getByLabel('Write what you signed'));
    await page.waitForTimeout(500); // a press right after a page has opened counts for nothing
    await page.getByLabel('Write what you signed').fill('Then it left.');
    await button(page, 'Save and go on').click();
    checks.theWordsAreItsEnglish = await until(async () => (await page.locator('[data-check] ol').innerText()).includes('Then it left.'));
  },

  /** One page with three sentences becomes three pages. The blocks in the picture say which one is really on the screen. */
  async twoPages(browser, checks) {
    const TEXT = 'We made soup. I helped her. Then we laughed.';
    const { page, errors } = await open(browser, { pages: [{ irisText: TEXT, startMs: 500, endMs: 8_000, authorCheck: 'yes', authorSaw: TEXT }, { startMs: 9_000, endMs: 11_800 }] });
    const video = page.locator('video');
    const paused = () => until(() => video.evaluate((v) => v.paused && !v.seeking));
    const still = async () => { await paused(); await sleep(250); return shownMs(video); };
    /** Every picture from now on until the clip stops, by the blocks in it. */
    const lastOf = async (name) => {
      await button(page, name).click();
      await until(() => video.evaluate((v) => !v.paused));
      const from = await shownMs(video);
      return { from, to: await still() };
    };
    const cutWhen = async (ms) => { await until(async () => (await shownMs(video)) >= ms); await button(page, 'Cut here').click(); return still(); };

    checks.notForOneSentence = await row(page, 2).getByText('Two sentences on one page?').count() === 0;
    await row(page, 1).locator('.row-line button').click();
    await settle();
    await button(page, 'Make two pages').click();
    checks.playsThePage = await until(async () => await video.evaluate((v) => !v.paused) && await shownMs(video) > 600);
    checks.theCutHasTheFocus = await focusIsOn(button(page, 'Cut here'));
    await button(page, 'Cut here').click();
    checks.aTooShortPartIsRefused = await seen(page.getByRole('alert').getByText('That is too early. Play a little more, then cut.')) && await button(page, 'Save as two pages').isDisabled();
    await button(page, 'Play page 1').click();
    const cut = await cutWhen(2_500);
    checks.stopsOnTheCut = cut >= 2_500 && cut < 3_400;
    const first = await lastOf('Play the first part');
    checks.theFirstPartEndsAtTheCut = first.from < 1_200 && first.to >= cut - 40 && first.to <= cut + 80;
    if (!checks.theFirstPartEndsAtTheCut) console.log(`twoPages: cut at ${cut} ms, the first part went from ${first.from} to ${first.to} ms`);
    const second = await lastOf('Play the second part');
    checks.theSecondPartBeginsAtTheCut = second.from >= cut && second.from < cut + 500 && second.to >= 7_900 && second.to <= 8_100;
    await button(page, 'A little later').click();
    const later = await still();
    await button(page, 'A little earlier').click();
    await still();
    await page.keyboard.press('ArrowLeft');
    const earlier = await still();
    checks.aStepIsATenth = Math.abs(later - cut - 100) <= 35 && Math.abs(cut - earlier - 100) <= 35;
    checks.nothingIsSavedYet = await page.locator('.strip-page').count() === 2 && (await stored(page, 'pages', pageId(1))).endMs === 8_000;
    await button(page, 'Save as two pages').click();
    const a = await waitStored(page, 'pages', pageId(1), { approvedText: 'We made soup.', irisText: 'We made soup.', authorCheck: 'unsure' });
    checks.asksAgain = await isOpen(page, 1) && await focusIsOn(row(page, 1).locator('h2')) && await seen(says(page, 'The English has changed. Is this what you signed?'));
    checks.savedWhereThePictureWas = Math.abs(a.endMs - earlier) <= 35;
    await settle();
    await button(page, 'Yes, I signed that').click();
    checks.theSecondHalfOpens = await until(() => page.locator('.strip-page').nth(1).locator('> [data-open]').count().then((c) => c === 1)) && await seen(says(page, 'I helped her. Then we laughed.'));
    await settle();
    await button(page, 'Make two pages').click();
    await cutWhen(5_000);
    await button(page, 'Cancel').click();
    checks.cancelLeadsBack = await focusIsOn(button(page, 'Make two pages')) && await page.locator('.strip-page').count() === 3;
    await settle();

    // Once more, with the keyboard alone.
    await page.keyboard.press('Enter');
    await until(async () => (await shownMs(video)) < 4_500); // not the picture of the last cut
    await until(async () => (await shownMs(video)) >= 5_000);
    await page.keyboard.press('Enter');
    checks.keyboardCuts = await seen(button(page, 'Play the first part'));
    for (let i = 0; i < 12 && !(await button(page, 'Save as two pages').evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    checks.threePages = await until(async () => await page.locator('.strip-page').count() === 4);
    const id = (n) => page.locator('.strip-page').nth(n).getAttribute('data-page');
    await waitStored(page, 'pages', await id(1), { approvedText: 'I helped her.' });
    const all = [];
    for (const n of [0, 1, 2]) all.push(await stored(page, 'pages', await id(n)));
    checks.eachHasItsSentence = all.map((p) => p.approvedText).join('|') === 'We made soup.|I helped her.|Then we laughed.';
    checks.theyMeet = all[0].startMs === 500 && all[0].endMs === all[1].startMs && all[1].endMs === all[2].startMs && all[2].endMs === 8_000;
    checks.noError = errors.length === 0;
  },

  /** On a phone, and the second reading comes while the cut is open. */
  async twoPagesOnAPhone(browser, checks) {
    const reading = { segments: null };
    const { page, live, errors } = await open(browser, {
      pages: [{ irisText: 'We made soup. I helped her.', startMs: 500, endMs: 8_000 }, { startMs: 9_000, endMs: 11_800 }], book: { wantsSecond: true },
    }, { reading, size: [390, 664] });
    const video = page.locator('video');
    await until(() => live.jobs === 1);
    await button(page, 'Make two pages').click();
    await until(async () => (await shownMs(video)) >= 3_000);
    await button(page, 'Cut here').click();
    const inView = async (name) => { const b = await button(page, name).boundingBox(); return b.y >= 330 && b.y + b.height <= 664; };
    checks.saveComesIntoView = await until(async () => await inView('Save as two pages') && await inView('Cut here') && await inView('A little later'));
    reading.segments = [
      { id: 'a', startMs: 900, endMs: 2_600, text: 'We made soap.', status: 'final' }, { id: 'b', startMs: 3_600, endMs: 7_500, text: 'I helped him.', status: 'final' },
    ];
    await waitStored(page, 'pages', pageId(1), { irisAgain: 'We made soap. I helped him.' }).catch(() => sleep(10_000));
    checks.theReadingWaits = await button(page, 'Save as two pages').isEnabled() && await says(page, PICK).count() === 0;
    await button(page, 'Save as two pages').dblclick();
    checks.eachHalfHasItsPick = !!(await waitStored(page, 'pages', pageId(1), { approvedText: 'We made soup.', irisAgain: 'We made soap.' })) && await seen(says(page, PICK));
    checks.theAnswersAreInView = await until(() => inView('Neither'));
    await settle();
    checks.aDoubleClickSavesOnce = await isOpen(page, 1) && await page.locator('.strip-page').count() === 3;
    checks.noError = errors.length === 0;
  },

  /** Another page is opened while the cut is open: the arrow keys are not for the cut any more. */
  async aCutLeftOpen(browser, checks) {
    const { page } = await open(browser, { pages: [{ irisText: 'We made soup. I helped her.', startMs: 500, endMs: 8_000 }, { startMs: 9_000, endMs: 11_800 }] });
    const video = page.locator('video');
    await button(page, 'Make two pages').click();
    await until(async () => (await shownMs(video)) >= 2_000);
    await button(page, 'Cut here').click();
    await row(page, 2).locator('.row-line button').click();
    await until(async () => (await shownMs(video)) >= 9_300);
    await video.evaluate((v) => v.pause());
    await sleep(300);
    await page.keyboard.press('ArrowRight');
    await sleep(500);
    checks.theArrowsLeaveThePictureAlone = await shownMs(video) >= 9_300;
    checks.nothingIsCut = await page.locator('.strip-page').count() === 2;
  },

  async noSentences(browser, checks) {
    const { page } = await open(browser, { pages: [] });
    checks.saysWhy = await seen(says(page, 'IRIS 5 found no sentences. This is still your story.')) && await next(page).isVisible();
    await button(page, 'Something missing? Add a page').click();
    await page.getByLabel('What did you sign here?').fill('Hello.');
    await button(page, 'Add this page').click();
    checks.aPageCanBeAdded = await seen(says(page, DONE)) && await page.locator('.strip-page').count() === 1;
  },

  async theName(browser, checks) {
    const { page } = await open(browser, { pages: 1 });
    await page.getByLabel('What name goes on the cover?').fill('Maya');
    checks.savesByItself = !!(await waitStored(page, 'books', BOOK, { authorNickname: 'Maya' }));
    await page.context().close();
    const sample = await open(browser, { pages: 1, book: { sample: true } });
    checks.noNameOnASample = await sample.page.getByLabel('What name goes on the cover?').count() === 0
      && await sample.page.getByText(/^Sample book\./).filter({ visible: true }).count() === 1;
  },

  async keyboardOnly(browser, checks) {
    const { page } = await open(browser, { pages: 3 });
    const tabTo = async (name) => {
      for (let i = 0; i < 60; i++) {
        await page.keyboard.press('Tab');
        if (await page.evaluate(() => (document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent).trim()) === name) return true;
      }
      return false;
    };
    checks.reachesYes = await tabTo('Yes, I signed that');
    await page.keyboard.press('Enter');
    await isOpen(page, 2); await settle();
    checks.reachesNotQuite = await tabTo('Not quite');
    await page.keyboard.press('Space');
    checks.focusInTheBox = await focusIsOn(page.getByLabel('Write what you signed'));
    await page.keyboard.type('My words.');
    checks.reachesSave = await tabTo('Save and go on');
    await page.keyboard.press('Enter');
    await isOpen(page, 3); await settle();
    checks.reachesNotSure = await tabTo("I'm not sure");
    await page.keyboard.press('Enter');
    checks.focusStaysInTheList = await focusIsOn(row(page, 3).locator('.row-line button'));
    checks.reachesNext = await tabTo('Next: teacher review');
    await page.keyboard.press('Enter');
    checks.goesOn = await page.waitForURL(`**/book/${BOOK}/review`, { timeout: 20_000 }).then(() => true, () => false);
  },

  /** The server asks for the consent again; then the video is translated, and the book weaves itself. */
  async upload(browser, checks) {
    const reading = { segments: [{ id: 'a', startMs: 200, endMs: 1_500, text: 'MOCKED: hello.', status: 'final' }] };
    const { page } = await open(browser, null, { reading, motion: 'no-preference' });
    await page.goto(`${BASE_URL}/upload`);
    await acceptTermsForVideo(page);
    await page.getByLabel('Signed video').setInputFiles({ name: 'IMG_0042.MOV', mimeType: 'video/quicktime', buffer: Buffer.from('MOCKED') });
    checks.saysWhatToDo = await seen(page.getByRole('alert').getByText(/^This browser cannot open the video\. On an iPhone choose Settings/)) && await button(page, 'Translate this video').count() === 0;
    await page.getByLabel('Signed video').setInputFiles({ name: 'my_story.webm', mimeType: 'video/webm', buffer: await makeTestClip(3) });
    checks.showsTheVideo = await seen(page.getByLabel('The video you chose')) && await seen(says(page, 'my_story.webm'));
    const refuse = (route) => route.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ error: { code: 'consent_required', message: 'MOCKED' } }) });
    await page.route('**/api/translate', refuse);
    await button(page, 'Translate this video').click();
    const first = says(page, 'Please accept the terms first.');
    checks.asksAgain = await seen(first, 20_000);
    await page.unroute('**/api/translate', refuse);
    await acceptTermsForVideo(page);
    checks.theMessageGoesTheFileStays = await until(async () => !(await first.isVisible())) && await says(page, 'my_story.webm').isVisible();
    await button(page, 'Translate this video').click();
    checks.makesTheBook = await seen(says(page, 'Making your book…'), 20_000);
    checks.opensCheck = await page.waitForURL('**/check', { timeout: 20_000 }).then(() => true, () => false) && await seen(says(page, QUESTION), 20_000);
  },
};

async function acceptTermsForVideo(page) {
  await page.getByRole('checkbox').first().check();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
}

const browser = await chromium.launch();
let ok = true;
for (const [name, run] of Object.entries(SCENARIOS)) {
  if (process.env.SCENARIO && process.env.SCENARIO !== name) continue;
  const checks = {};
  try { await run(browser, checks); } catch (e) { checks.completed = false; console.log(name, e.message.split('\n').slice(0, 4).join(' ')); }
  const failed = Object.keys(checks).filter((key) => checks[key] !== true);
  ok &&= failed.length === 0;
  console.log(`MOCKED ${name}: ${Object.keys(checks).length - failed.length} of ${Object.keys(checks).length} checks${failed.length ? `, FAILED: ${failed.join(', ')}` : ''}`);
  for (const context of browser.contexts()) await context.close();
}
await browser.close();
process.exit(ok ? 0 : 1);
