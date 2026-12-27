// MOCKED smoke of the way from "Start" to a book with its second reading: /sign, /sample and /record, and then /book/[id]/check.
// A fake camera, a fake peer connection and mocked answers, in a real browser.
// No Sign-Speak API calls, no Blob calls, no credit cost.
// Requires a running server (BASE_URL). Prints check results only.
// SCENARIO=busy runs one scenario, SCENARIO=busy,limits runs two; the names are the keys of SCENARIOS below.
// The `sample` ones need ffmpeg: the smoke answers with a clip of its own.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { acceptSampleTerms, acceptTerms, sampleQuestion, termsQuestion } from './lib/consent.mjs';
import { ACTIVITY, ADMITTED, DELTA, DONE, ENDED, FAKE_CAMERA, mockLiveService, say, STORY, WAITING } from './lib/mockLive.mjs';
import { seedBook, stored, waitStored } from './lib/seed.mjs';
import { isShared, shareBook } from './lib/shareBook.mjs';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';
const RECORD_ONLY = 'Sign now, translate after I stop';
const WRITE_YOURSELF = 'Record and write the pages yourself';
const STOP = 'Stop and make my book';

/** True once the locator is visible, false after the timeout. */
const seen = (locator, timeout = 15_000) => locator.waitFor({ timeout }).then(() => true, () => false);
/** Check says some lines twice, for a wide window and for a phone, and shows one of them. */
const says = (page, text) => page.getByText(text, { exact: true }).filter({ visible: true });
const button = (page, name) => page.getByRole('button', { name, exact: true });
const hasFocus = (locator) => locator.evaluate((el) => el === document.activeElement);
/** The status line, and only when it says exactly this. */
const cue = (page, label, hint) => {
  const line = page.locator('main').getByRole('status').filter({ has: page.getByText(label, { exact: true }) });
  return hint ? line.filter({ has: page.getByText(hint, { exact: true }) }) : line;
};
/** The strip over the picture. It is cloth only while the person is being recorded. */
const isLive = (page) => page.locator('main').getByRole('status').first().evaluate((el) => getComputedStyle(el.parentElement).backgroundColor === 'rgb(208, 16, 111)');
const clock = (page) => page.locator('main').getByText(/\d:\d\d left$/);
const draft = (page) => page.getByRole('region', { name: 'AI draft, still changing' });
const KEEP_SIGNING = 'Keep signing. The rest of the English comes after you stop.';
/** Where the draft, the picture and Stop stand, and how far the page reaches. All of it has to stand still while a person signs. */
const layout = async (page) => {
  const boxes = await Promise.all([draft(page), page.locator('video'), button(page, STOP)].map((l) => l.boundingBox()));
  return [...boxes.flatMap((b) => [b.x, b.y, b.width, b.height]), await page.evaluate(() => document.documentElement.scrollHeight)].join();
};
/** The book has no live English, so it has the whole video translated by itself, once. Here the upload is refused. */
const translatesByItself = async (page, live) =>
  await seen(says(page, 'We could not upload this video. Please try again in a few minutes.'), 30_000)
  && await button(page, 'Translate the whole video').isVisible() && live.translations.size === 1;
const READING = 'IRIS 5 is reading your story a second time. You can go on.';
const OTHER_WORDS = 'IRIS 5 read your story twice. On 2 pages it wrote something else. You decide.';
const wayOn = (page) => page.getByText('Did the AI miss a lot?', { exact: true });
/** Nothing on the page speaks of a second reading, and nothing went wrong. */
const silent = async (page) => await page.getByText('IRIS 5').filter({ visible: true }).count() === 0
  && await page.locator('main').getByRole('alert').count() === 0;
/** Signing went well, so the book has the video read once more. Here that upload is refused, and nobody hears about it. */
const refusedInSilence = async (page, live) =>
  await until(() => live.translations.size > 0) && await seen(wayOn(page)) && await silent(page) && live.translations.size === 1;
const secondsLeft = async (page) => {
  const [, m, s] = (await clock(page).innerText()).match(/(\d):(\d\d) left$/);
  return Number(m) * 60 + Number(s);
};
const calls = (page) => page.evaluate(() => window.mockLive.calls());
const made = (page) => page.evaluate(() => window.mockLive.count);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** True as soon as the condition holds, false if it never does. */
const until = async (condition, timeout = 10_000) => {
  for (const end = Date.now() + timeout; Date.now() < end; await sleep(100)) if (await condition()) return true;
  return false;
};
/** `n` calls were ended with the service, and no connection is open any more. */
const allEnded = (page, live, n) => until(async () => live.hungUp === n && (await calls(page)).every((c) => c.state === 'closed'));
/** Presses right after the buttons have moved are ignored on purpose (double clicks), so a test has to wait that out. */
const GUARD_MS = 1_200;
/** From the start of recognition: how long the app shows provisional text. */
const LIVE_TEXT_MS = 30_000;

/** A moving test picture, wider than the app's own 4:3. Made in a temp folder, and nothing of it stays. */
function makeClip(seconds = 4) {
  const dir = mkdtempSync(join(tmpdir(), 'signstory-clip-'));
  try {
    const file = join(dir, 'clip.webm');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `testsrc=size=320x180:rate=15:duration=${seconds}`,
      '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '500k', file]);
    return readFileSync(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
/** What a video shows right now: 16 rows of 16 pixels, with 4 numbers each. */
const picture = (video) => video.evaluate((el) => {
  const ctx = Object.assign(document.createElement('canvas'), { width: 16, height: 16 }).getContext('2d');
  ctx.drawImage(el, 0, 0, 16, 16);
  return [...ctx.getImageData(0, 0, 16, 16).data];
});
/** The same numbers, read from the screen: Chromium gives nothing but black for a video of a stream that is paused. */
const pictureOnScreen = async (page, video) => {
  const png = (await video.screenshot({ animations: 'disabled' })).toString('base64');
  return page.evaluate(async (data) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'image/png' }), { resizeWidth: 640, resizeHeight: 480, resizeQuality: 'high' }); // the size of the recording
    const ctx = Object.assign(document.createElement('canvas'), { width: 16, height: 16 }).getContext('2d');
    ctx.drawImage(bitmap, 0, 0, 16, 16);
    return [...ctx.getImageData(0, 0, 16, 16).data];
  }, png);
};
/** The recording is compressed, and edges fall on other pixels, so one value in twenty may be far off. A wrong picture differs in more. */
const looksLike = (a, b) => a.filter((v, i) => Math.abs(v - b[i]) > 60).length <= a.length / 20;
const isBlack = (pixels) => pixels.every((v, i) => i % 4 === 3 || v < 10);
const same = (a, b, tolerance = 10) => a.every((v, i) => Math.abs(v - b[i]) <= tolerance);
/** Is this row nothing but the light ground around the clip? */
const isGround = (pixels, row) => pixels.slice(row * 64, (row + 1) * 64).every((v) => v > 230);

/**
 * To the browser, Playwright's tabs are always in front. So this only tells the app that its tab is hidden, and what the browser
 * itself does to a hidden tab is not tested here: it then draws about one picture a second.
 */
const setTab = (page, state) => page.evaluate((visibilityState) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: visibilityState });
  document.dispatchEvent(new Event('visibilitychange'));
}, state);

const CHECK = /\/book\/[^/]+\/check/;

/** `clip.file` is what the page gets when it asks for a video. Without one, the video is not found. `clip.breaksAt` is the byte where it breaks off, after `clip.breaksWhen`. */
async function openSign(browser, { path = '/sign', clip, cameraBlocked, canSkipTime = false, agree = true, context: options } = {}) {
  const context = await browser.newContext(options);
  // An empty page takes the place of Check, so that a story goes on only where a test says so, see openBook().
  await context.route(CHECK, (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>MOCKED</title>' }));
  const live = await mockLiveService(context, BASE_URL, { cameraBlocked });
  if (clip) {
    await context.route((url) => url.protocol.startsWith('http'), async (route) => {
      if (route.request().resourceType() !== 'media') return route.fallback();
      const from = Number(route.request().headers().range?.match(/\d+/)?.[0] ?? 0);
      const to = clip.breaksAt ?? clip.file?.length ?? 0;
      if (from >= to) {
        await clip.breaksWhen;
        return route.fulfill({ status: 404 }).catch(() => {}); // the page may be gone by now
      }
      return route.fulfill({
        status: 206, contentType: 'video/webm', body: clip.file.subarray(from, to),
        headers: { 'access-control-allow-origin': '*', 'content-range': `bytes ${from}-${to - 1}/${clip.file.length}` },
      });
    });
  }
  const page = await context.newPage();
  if (canSkipTime) await page.clock.install(); // the page's own clock can jump ahead, so nobody waits five minutes
  await page.goto(`${BASE_URL}${path}`);
  if (agree) await (path === '/sample' ? acceptSampleTerms(page) : acceptTerms(page));
  return { live, page };
}

async function pressStart(page) {
  await button(page, 'Start').waitFor({ timeout: 30_000 });
  await button(page, 'Start').click();
  await cue(page, 'Wait').waitFor({ timeout: 15_000 });
}

/** The screen that makes a book without AI, and the address of every request it sends. Nothing is mocked and nothing is blocked. */
async function openRecord(browser) {
  const context = await browser.newContext();
  const asked = [];
  context.on('request', (r) => asked.push(r.url()));
  const page = await context.newPage();
  await page.goto(`${BASE_URL}/record`);
  return { page, asked };
}
/** Everything but our own pages: other sites, and our routes that send something on. */
const sentOut = (asked) => asked.filter((url) => url.startsWith('http') && (!url.startsWith(new URL(BASE_URL).origin) || new URL(url).pathname.startsWith('/api/')));

/** Signs the whole MOCKED story and waits for its book. */
async function signStory(page) {
  await pressStart(page);
  await say(page, ADMITTED);
  await cue(page, 'Sign now').waitFor({ timeout: 15_000 });
  await sleep(3_000); // the last sentence of the MOCKED text ends after 2.3 seconds
  await button(page, STOP).click();
  await say(page, DONE(STORY));
  const book = await savedBook(page);
  await openBook(page);
  return book;
}

const bookId = (page) => page.url().match(/\/book\/([^/]+)/)[1];
/** From now on Check is the real one. The second reading runs there, and a book without live English translates itself there. */
async function openBook(page) {
  await page.context().unroute(CHECK);
  await page.goto(`${BASE_URL}/book/${bookId(page)}/check`);
  await page.getByRole('heading', { level: 1, name: 'Check your story' }).waitFor({ timeout: 30_000 });
}
const pagesOf = (page) => page.locator('.strip-page');
/** Goes to another step with the bar at the top. */
async function toStep(page, step, title) {
  await page.locator(`nav[aria-label="Steps"] a[href$="/${step}"]`).click();
  await page.getByRole('heading', { level: 1, name: title }).waitFor({ timeout: 15_000 });
}
/** The same signing at the same time: a page begins 300 ms before its sentence and ends 300 ms after it. `text` says what is read there. */
const readAgain = (list, text) => list.map((p, i) => ({ id: `gaze_${i}`, startMs: p.startMs + 300, endMs: p.endMs - 300, text: text(p, i), status: 'final' }));

/** The book whose Check has opened by itself, as it is stored on this device. */
async function savedBook(page) {
  await page.waitForURL(/\/book\/[^/]+(\/check)?$/, { timeout: 45_000 });
  return page.evaluate(async (id) => {
    const db = await new Promise((res, rej) => { const q = indexedDB.open('signstory', 1); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    const read = (request) => new Promise((res, rej) => { request.onsuccess = () => res(request.result); request.onerror = () => rej(request.error); });
    try {
      const tx = db.transaction(['books', 'pages', 'videos']);
      const book = await read(tx.objectStore('books').get(id));
      const list = (await read(tx.objectStore('pages').index('byBook').getAll(id))).sort((a, b) => a.order - b.order);
      const video = await read(tx.objectStore('videos').get(book.videoId));
      const { title, sample, noAi, live, wantsBatch, wantsSecond, secondReading, durationMs, timing } = book;
      return {
        title, sample, noAi, live, wantsBatch, wantsSecond, secondReading, durationMs, list, pages: list.length, hasVideo: video.data.byteLength > 0,
        storyMs: timing && durationMs - (timing.offsetMs - timing.correctionMs), // from "Sign now" to Stop
      };
    } finally { db.close(); }
  }, bookId(page));
}

const SCENARIOS = {
  async terms(browser, checks) {
    const { page, live } = await openSign(browser, { agree: false });
    checks.asksFirst = await seen(termsQuestion(page), 30_000);
    await button(page, 'Continue').click();
    checks.continueNeedsTheTick = await seen(page.getByText('Tick the box to continue.', { exact: true })) && await termsQuestion(page).isVisible();
    await sleep(1_000); // time for whatever stands behind the question to start, if it could
    checks.noCameraBeforeTheTick = (await made(page)).cameras === 0;
    checks.noRequestBeforeTheTick = live.asked === 0;

    await acceptTerms(page);
    checks.thenItOpens = await seen(cue(page, 'Ready'), 30_000) && (await made(page)).cameras > 0;
    await page.reload();
    checks.notAskedAgainInThisTab = await seen(cue(page, 'Ready'), 30_000) && !(await termsQuestion(page).isVisible());
    // Whoever signs has agreed for themselves. A video of somebody else is another question.
    await page.goto(`${BASE_URL}/upload`);
    checks.anotherPersonsVideoIsAsked = await seen(page.getByRole('checkbox', { name: 'The person signing in this video agrees' }), 30_000)
      && await page.locator('input[type=file]').count() === 0;

    const tab = await page.context().newPage();
    await tab.goto(`${BASE_URL}/sign`);
    checks.anotherTabIsAsked = await seen(termsQuestion(tab), 30_000) && (await made(tab)).cameras === 0;
    const other = await openSign(browser, { agree: false });
    checks.anotherBrowserIsAsked = await seen(termsQuestion(other.page), 30_000) && (await made(other.page)).cameras === 0;
  },

  /** The server does not take the consent any more, for example because the documents have changed since the page was opened. */
  async askedAgain(browser, checks) {
    const { page, live } = await openSign(browser, { canSkipTime: true });
    let answer;
    live.hold = new Promise((resolve) => { answer = resolve; });
    live.refuseWith = 403;
    await pressStart(page);
    await page.clock.fastForward(10_000);
    await button(page, RECORD_ONLY).click();
    const recording = cue(page, 'Sign now', 'Your video is recording. We translate it after you stop.');
    await recording.waitFor({ timeout: 15_000 });
    await sleep(1_500); // a recorder that ran for a blink has no bytes yet, and an empty file is not saved
    const before = await made(page);
    answer();
    checks.asksAgain = await seen(termsQuestion(page), 30_000) && await hasFocus(termsQuestion(page));
    const after = await made(page);
    checks.recordingGoesOn = await recording.isVisible() && after.cameras === before.cameras && after.recorders === before.recorders;
    await button(page, STOP).click();
    const book = await savedBook(page);
    checks.recordingIsNotLost = book.live === 'not_started' && book.wantsBatch === true && book.hasVideo;
    await openBook(page);
    checks.asksBeforeItTranslates = await seen(termsQuestion(page), 15_000);

    // Asked again after Start: whoever agrees has pressed Start already, so nobody presses it again.
    const second = await openSign(browser);
    second.live.refuseWith = 403;
    await button(second.page, 'Start').click({ timeout: 30_000 });
    await termsQuestion(second.page).waitFor({ timeout: 15_000 });
    second.live.refuseWith = null;
    await acceptTerms(second.page);
    checks.triesAgainByItself = await until(() => second.live.asked === 2) && await seen(cue(second.page, 'Wait'));
    await say(second.page, ADMITTED);
    checks.reachesSignNow = await seen(cue(second.page, 'Sign now'));
  },

  async normal(browser, checks) {
    const { page, live } = await openSign(browser);
    checks.saysHowToStart = await seen(cue(page, 'Ready', 'Press Start. Then wait until you see "Sign now".'), 30_000);
    const start = await button(page, 'Start').boundingBox();
    await button(page, 'Start').dblclick({ position: { x: start.width - 30, y: start.height / 2 } }); // Cancel appears right there
    checks.saysWait = await seen(cue(page, 'Wait', 'Getting live translation ready.'));
    await say(page, WAITING(1));
    await sleep(1_500);
    checks.waitingRoomIsNotBusy = await cue(page, 'Wait', 'Getting live translation ready.').isVisible();
    checks.doubleClickDidNotCancel = (await calls(page)).length === 1;
    checks.clockStandsStill = (await secondsLeft(page)) === 180;
    checks.notToldToSignYet = !(await cue(page, 'Sign now').isVisible()) && !(await calls(page))[0].sent.includes('slr.start');

    await say(page, ADMITTED);
    checks.saysSignNow = await seen(cue(page, 'Sign now', 'Live English is on. Take your time.'));
    checks.recognitionStartedOnce = (await calls(page))[0].sent.join() === 'slr.start';
    checks.stripAndEdgeAreCloth = await isLive(page);
    // Start and Cancel are gone by now. The keyboard focus must not be gone with them.
    checks.focusFollowsTheButtons = await hasFocus(button(page, STOP));
    await sleep(2_000);
    const left = await secondsLeft(page);
    checks.clockFalls = left < 180 && left > 150;
    await say(page, ACTIVITY('signing'));
    checks.seesSigning = await seen(cue(page, 'Signing', 'We see you signing.'));

    checks.saysWhereTheDraftWillBe = await draft(page).getByText('The AI draft appears here while you sign.').isVisible();
    const before = await layout(page);
    await say(page, DELTA(STORY[0]));
    checks.draftShown = await seen(draft(page).getByText(STORY[0], { exact: true }));
    checks.oneLineMovesNothing = await layout(page) === before;
    await say(page, DELTA(STORY.slice(0, 3).join(' ')));
    checks.lastTwoSentences = await seen(draft(page).getByText(STORY[2], { exact: true }))
      && await draft(page).getByText(STORY[1], { exact: true }).isVisible() && !(await draft(page).getByText(STORY[0]).isVisible());
    const long = [`MOCKED: first ${'very long '.repeat(20)}sentence.`, `MOCKED: last ${'very long '.repeat(20)}sentence.`];
    await say(page, DELTA(long.join(' ')));
    const last = draft(page).getByText(long[1], { exact: true });
    checks.longTextMovesNothing = await seen(last) && await layout(page) === before;
    const [words, box] = [await last.boundingBox(), await draft(page).boundingBox()];
    checks.newestWordsAreInTheBox = words.height > 100 && words.y + words.height <= box.y + box.height + 0.5;

    await sleep(1_500); // the MOCKED story is 2.3 seconds long, and a sentence after the end of the video would be unconfirmed
    await button(page, STOP).dblclick();
    checks.saysFinishing = await seen(cue(page, 'Finishing', 'A long story can take 15 seconds.'));
    checks.recognitionStopped = await until(async () => (await calls(page))[0].sent.join() === 'slr.start,slr.stop', 3_000); // the last pictures get 0.6 seconds
    await say(page, DONE(STORY));
    checks.saysThatItMakesTheBook = await seen(page.getByRole('status').getByText('Making your book…', { exact: true }), 5_000);
    const book = await savedBook(page);
    checks.checkOpens = page.url().endsWith('/check');
    checks.bookIsComplete = book.live === 'complete' && book.pages === 6 && book.hasVideo;
    await openBook(page);
    await pagesOf(page).nth(5).waitFor({ timeout: 15_000 });
    const pages = await pagesOf(page).allInnerTexts();
    checks.onePagePerSentence = pages.length === 6 && STORY.every((sentence, i) => pages[i].includes(sentence));
    checks.nothingUnconfirmed = book.list.every((p) => !p.unconfirmed);
    checks.callEnded = live.hungUp === 1;
    let asked = 0;
    page.on('dialog', (d) => { asked++; void d.accept(); });
    await page.reload();
    checks.savedBookIsNotAtRisk = asked === 0;
    checks.oneSecondReadingRefusedInSilence = await refusedInSilence(page, live);
  },

  async long(browser, checks) {
    const { page, live } = await openSign(browser, { canSkipTime: true });
    const keepSigning = page.getByText(KEEP_SIGNING);
    await pressStart(page);
    await say(page, ADMITTED);
    await cue(page, 'Sign now').waitFor({ timeout: 15_000 });
    await page.clock.fastForward(20_000);
    await say(page, DELTA(STORY.slice(0, 2).join(' ')));
    checks.draftShown = await seen(draft(page).getByText(STORY[1], { exact: true })) && !(await keepSigning.isVisible());
    const before = await layout(page);
    await page.clock.fastForward(11_000);
    await say(page, DELTA('MOCKED: something it made up.'));
    checks.saysKeepSigning = await seen(keepSigning);
    checks.keepsTheTextItTrusts = await draft(page).getByText(STORY[1], { exact: true }).isVisible()
      && !(await page.getByText('MOCKED: something it made up.').isVisible());
    checks.nothingMoves = await layout(page) === before;
    checks.liveEnglishIsNotOn = await cue(page, 'Sign now', 'Your video is still recording.').isVisible();

    await page.clock.fastForward(100_000);
    await button(page, STOP).click();
    const finishing = cue(page, 'Finishing', 'A long story can take 15 seconds.');
    checks.saysFinishing = await seen(finishing) && !(await draft(page).isVisible()) && !(await isLive(page));
    await page.clock.fastForward(12_000);
    await sleep(500);
    checks.stillWaitsForTheFinalText = await finishing.isVisible();
    await say(page, DONE(STORY));
    const book = await savedBook(page);
    checks.lateFinalTextMakesThePages = book.live === 'complete' && book.pages === 6;
    await openBook(page);
    checks.oneSecondReadingRefusedInSilence = await refusedInSilence(page, live);
  },

  /** IRIS 5 reads the whole video once more after Stop. Its answer is MOCKED too: other words on two of the six pages. */
  async secondReading(browser, checks) {
    const { page, live } = await openSign(browser);
    live.reading = { segments: null };
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const first = await signStory(page);
    const note = page.getByRole('status').filter({ hasText: 'IRIS 5', visible: true });
    checks.saysThatItReads = await seen(says(page, READING)) && !(await wayOn(page).isVisible());
    checks.sendsOneTranslation = await until(() => live.jobs === 1) && live.translations.size === 1;
    checks.wishIsGoneAtOnce = await until(async () => !(await savedBook(page)).wantsSecond);

    // A second tab of the same person: it has the consent, too.
    const [tab] = await Promise.all([page.context().waitForEvent('page'), page.evaluate(() => { window.open(location.href); })]);
    checks.secondTabIsSilent = await seen(wayOn(tab), 30_000) && await silent(tab) && await tab.evaluate(() => sessionStorage.length > 0);
    await tab.close();

    await toStep(page, 'review', 'Teacher review');
    await toStep(page, 'write', 'Write it in your own words');
    await toStep(page, 'check', 'Check your story');
    checks.goesOnOverScreens = await seen(says(page, READING)) && live.jobs === 1;

    const top = () => pagesOf(page).first().evaluate((el) => el.getBoundingClientRect().top + scrollY);
    const before = await top();
    const OTHER = { 1: 'MOCKED: I looked for him everywhere.', 4: 'MOCKED: then we found her.' };
    live.reading.segments = readAgain(first.list, (_, i) => OTHER[i] ?? STORY[i].toUpperCase());
    checks.saysOnHowManyPages = await seen(says(page, OTHER_WORDS)) && await note.count() === 1;
    checks.nothingMoved = await top() === before;
    checks.wayOnIsBack = await wayOn(page).isVisible();
    checks.storedAsItCame = await until(async () => (await savedBook(page)).secondReading?.length === 6);
    const { list } = await savedBook(page);
    checks.onlyTheOtherPagesChange = list.every((p, i) => p.irisAgain === OTHER[i]);
    checks.noWordOfTheBookChanges = list.every((p, i) => p.approvedText === STORY[i] && p.irisText === STORY[i] && !p.authorCheck);

    await page.reload();
    checks.reloadSaysTheSame = await seen(says(page, OTHER_WORDS));
    await sleep(1_500); // time for a second translation to start, if one could
    checks.nothingMoreIsSent = live.translations.size === 1 && live.jobs === 1;

    // Whoever wants that reading for the whole book can take it. It is on this device already.
    await wayOn(page).click();
    await button(page, 'Take it for every page').click();
    checks.takenWithoutARequest = await seen(says(page, 'Every page has the new reading now. Please check the pages again.'))
      && await until(async () => (await savedBook(page)).list.every((p, i) => p.approvedText === (OTHER[i] ?? STORY[i].toUpperCase()) && !p.irisAgain))
      && live.translations.size === 1;
    checks.nothingLeftToOffer = !(await button(page, 'Take it for every page').isVisible()) && await silent(page);
    checks.noScriptError = errors.length === 0;
  },

  /** It is there while the person is on another step. The book takes it, and Check says so afterwards. */
  async readingOnAnotherStep(browser, checks) {
    const { page, live } = await openSign(browser);
    live.reading = { segments: null };
    const { list } = await signStory(page);
    const id = bookId(page);
    checks.itReads = await until(() => live.jobs === 1);
    await toStep(page, 'write', 'Write it in your own words');
    live.reading.segments = readAgain(list, (p, i) => (i < 2 ? `MOCKED: other words ${i + 1}.` : p.irisText));
    checks.theBookTakesIt = await until(async () => (await stored(page, 'books', id)).secondReading?.length === list.length);
    checks.itStaysOnThatStep = new URL(page.url()).pathname === `/book/${id}/write`;
    await toStep(page, 'check', 'Check your story');
    checks.checkSaysSo = await seen(says(page, OTHER_WORDS));
    checks.sentOnce = live.jobs === 1 && live.translations.size === 1;
  },

  /** While one tab waits for the second reading, a teacher finishes and shares the book in another one. Sharing is MOCKED too. */
  async twoTabs(browser, checks) {
    const { page, live } = await openSign(browser);
    live.reading = { segments: null };
    const { list } = await signStory(page);
    const id = bookId(page);
    checks.oneTabWaits = await seen(says(page, READING)) && await until(() => live.jobs === 1);

    const tab = await page.context().newPage();
    await tab.goto(`${BASE_URL}/book/${id}/review`);
    const TEACHER = 'MOCKED: the teacher wrote this sentence.';
    for (let n = 1; n <= list.length; n++) {
      const box = tab.getByLabel(`English for page ${n}`, { exact: true });
      await box.waitFor({ timeout: 30_000 });
      if (n === 2) await box.fill(TEACHER);
      await sleep(400); // a press right after a page has opened counts for nothing
      await button(tab, n < list.length ? 'Approve and next' : 'Approve').click();
    }
    await says(tab, 'Every page is approved.').waitFor({ timeout: 10_000 });
    await waitStored(tab, 'books', id, { status: 'approved' });
    checks.sharedInTheOtherTab = await shareBook(tab, BASE_URL, id);

    live.reading.segments = readAgain(list, (p, i) => (i === 0 ? 'MOCKED: other words.' : p.irisText));
    checks.theReadingArrives = await until(async () => (await stored(page, 'books', id)).secondReading?.length === list.length);
    const book = await stored(page, 'books', id);
    const now = (await savedBook(page)).list;
    checks.theTeachersWorkStays = book.status === 'approved' && now.every((p) => p.approved) && now[1].approvedText === TEACHER;
    checks.theLinkCanStillBeRevoked = await isShared(page, id);
    checks.theFirstTabShowsIt = await seen(page.getByRole('link', { name: /^Share\s*, done/ })) && await seen(says(page, TEACHER));
    checks.noNoteAboutAFinishedBook = await silent(page);
  },

  /** The book is deleted in another tab before the second reading arrives: it must not come back. */
  async deletedMeanwhile(browser, checks) {
    const { page, live } = await openSign(browser);
    live.reading = { segments: null };
    const { list } = await signStory(page);
    const id = bookId(page);
    checks.itWaits = await until(() => live.jobs === 1);
    await page.evaluate(async ({ id, pages }) => {
      const db = await new Promise((res) => { const q = indexedDB.open('signstory', 1); q.onsuccess = () => res(q.result); });
      const tx = db.transaction(['books', 'pages'], 'readwrite');
      tx.objectStore('books').delete(id);
      for (const p of pages) tx.objectStore('pages').delete(p);
      await new Promise((res) => { tx.oncomplete = res; });
      db.close();
    }, { id, pages: list.map((p) => p.id) });
    live.reading.segments = readAgain(list, () => 'MOCKED: other words.');
    checks.theScreenNoticesIt = await seen(says(page, 'This book is not on this device.'), 20_000) && await pagesOf(page).count() === 0;
    checks.itDoesNotComeBack = await stored(page, 'books', id) === undefined && await stored(page, 'pages', list[0].id) === undefined;
  },

  /** A teacher merges two pages in one tab while the student writes on the second of them in another one. */
  async mergedWhileWriting(browser, checks) {
    const context = await browser.newContext();
    const teacher = await context.newPage();
    const { book } = await seedBook(teacher, { baseUrl: BASE_URL, pages: 3 });
    const at = `${BASE_URL}/book/${book.id}`;
    const first = `${book.id}-p1`;
    await teacher.goto(`${at}/review`);
    await button(teacher, 'More').waitFor({ timeout: 30_000 });
    const student = await context.newPage();
    await student.goto(`${at}/write#page-2`);
    const box = student.locator('textarea');
    await box.fill('MOCKED: my own words.');
    await waitStored(student, 'pages', `${book.id}-p2`, { myEnglish: 'MOCKED: my own words.' });
    for (const name of ['More', 'Merge with next', 'Yes, merge']) {
      await button(teacher, name).click();
      await sleep(400); // a press right after a question has appeared counts for nothing
    }
    checks.theirWordsMove = await until(async () => (await stored(teacher, 'pages', first)).myEnglish === 'MOCKED: my own words.');
    checks.theStudentSeesTheMerge = await seen(says(student, 'Page 2 of 2')) && await box.inputValue() === '';
    await button(student, 'Previous page').click();
    checks.theWordsAreInTheBox = await until(async () => await box.inputValue() === 'MOCKED: my own words.');
  },

  /** A book of a story that was signed in another tab: this one was never asked, so it sends nothing and asks nothing. */
  async noConsent(browser, checks) {
    const context = await browser.newContext();
    const live = await mockLiveService(context, BASE_URL);
    live.reading = { segments: null };
    const page = await context.newPage();
    const { book } = await seedBook(page, { baseUrl: BASE_URL, pages: 3, book: { wantsSecond: true } });
    await page.goto(`${BASE_URL}/book/${book.id}/check`);
    checks.bookIsThere = await seen(pagesOf(page).nth(2), 30_000) && await wayOn(page).isVisible();
    await sleep(1_500); // time for a translation to start, if one could
    checks.nothingIsSent = live.translations.size === 0 && live.jobs === 0;
    checks.nothingIsAsked = await silent(page) && !(await termsQuestion(page).isVisible());
    checks.theWishStays = (await stored(page, 'books', book.id)).wantsSecond === true;
    await wayOn(page).click();
    await button(page, 'Translate the whole video').click();
    checks.asksAboutARecordedVideo = await seen(termsQuestion(page)) && await page.getByText('If we translate a whole video, a copy passes').isVisible()
      && await page.getByText('After you stop').count() === 0;
  },

  async busy(browser, checks) {
    const { page, live } = await openSign(browser);
    await pressStart(page);
    const startedAt = Date.now();
    await say(page, WAITING(3));
    checks.saysPlaceInLine = await seen(cue(page, 'Wait', 'Live translation is busy. You are number 3 in line.'));
    await sleep(Math.max(0, 7_000 - (Date.now() - startedAt)));
    checks.notOfferedTooEarly = !(await button(page, RECORD_ONLY).isVisible());
    checks.recordingOffered = await seen(button(page, RECORD_ONLY));
    checks.offeredAfterTenSeconds = Date.now() - startedAt < 15_000;
    await button(page, RECORD_ONLY).dblclick(); // the second click lands where Stop appears
    const recording = cue(page, 'Sign now', 'Your video is recording. We translate it after you stop.');
    checks.saysSignNow = await seen(recording);
    checks.clockRuns = await seen(clock(page));
    checks.noEmptyDraftPromise = !(await draft(page).isVisible());
    checks.liveCallEnded = await allEnded(page, live, 1);

    // The attempt is over: nothing it still says may change the screen or start recognition.
    await page.evaluate((late) => { late.forEach((e) => window.mockLive.say(e)); window.mockLive.drop(); }, [ADMITTED, ENDED]);
    await sleep(GUARD_MS);
    checks.lateEventsIgnored = await recording.isVisible() && (await calls(page))[0].sent.length === 0;

    await button(page, STOP).click();
    const book = await savedBook(page);
    checks.bookHasNoLiveEnglish = book.live === 'not_started' && book.pages === 0 && book.hasVideo;
    // The recording began at Start, so it is longer than the wait.
    checks.oneRecordingFromStart = book.durationMs > 10_000;
    await openBook(page);
    checks.translatesByItself = await translatesByItself(page, live);
  },

  async refused(browser, checks) {
    const { page, live } = await openSign(browser);
    live.refuseWith = 429;
    await button(page, 'Start').click({ timeout: 30_000 });
    checks.saysItDidNotStart = await seen(cue(page, 'Live translation did not start', 'Too many live sessions from this network. Try again later.'));
    checks.bothWaysOn = await button(page, 'Try again').isVisible() && await button(page, RECORD_ONLY).isVisible();
    checks.noEmptyBookOffered = !(await button(page, 'Save what I have').isVisible());
    const before = await made(page);

    live.refuseWith = null;
    await sleep(GUARD_MS);
    await button(page, 'Try again').click();
    checks.waitsAgain = await seen(cue(page, 'Wait', 'Getting live translation ready.'));
    await say(page, ADMITTED);
    checks.reachesSignNow = await seen(cue(page, 'Sign now', 'Live English is on. Take your time.'));
    const after = await made(page);
    checks.sameCameraNewRecording = after.cameras === before.cameras && after.recorders === before.recorders + 1;

    // The connection breaks in the middle of the story: the recording goes on and can be saved.
    await say(page, DELTA(STORY[0]));
    await seen(draft(page).getByText(STORY[0]));
    await sleep(1_500); // a recorder that ran for a blink has no bytes yet, and an empty file is not saved
    await page.evaluate(() => window.mockLive.drop());
    checks.saysItStopped = await seen(cue(page, 'Live translation stopped', 'The live connection was lost. Your video is still recording. Press "Save what I have".'));
    checks.clockGoesOn = await clock(page).isVisible();
    checks.draftNoLongerPromised = !(await draft(page).isVisible());
    await button(page, 'Save what I have').click();
    const book = await savedBook(page);
    checks.noPageFromTheDraft = book.live === 'partial' && book.pages === 0 && book.hasVideo;
    await openBook(page);
    checks.translatesByItself = await translatesByItself(page, live);
  },

  /** Two refusals where another try is no use. Nothing on the screen promises more than what can still come. */
  async refusals(browser, checks) {
    for (const [code, name, says, way] of [
      ['live_disabled', 'onlyLiveIsOff', 'Live translation is turned off right now.', RECORD_ONLY],
      ['translation_off', 'allIsOff', 'Translation is off right now.', WRITE_YOURSELF],
      ['credits_exhausted', 'noCredit', 'Translation is off right now.', WRITE_YOURSELF],
    ]) {
      const { page, live } = await openSign(browser);
      live.refuseWith = code;
      await button(page, 'Start').click({ timeout: 30_000 });
      checks[`${name}Says`] = await seen(cue(page, 'Live translation did not start', says));
      checks[`${name}OneWay`] = await button(page, way).isVisible() && await page.locator('main button').count() === 1;
      const off = way === WRITE_YOURSELF;
      const sample = page.getByRole('link', { name: 'Open the sample book' });
      checks[`${name}SampleBook`] = off ? await sample.getAttribute('href') === '/s/sample' : await sample.count() === 0;
      // Without translation no sentence becomes a page by itself, and no AI drafts anything.
      const sheet = await page.locator('main').innerText();
      checks[`${name}AdviceIsTrue`] = off === !sheet.includes('Each sentence becomes a page') && off === !sheet.includes('Draft English by AI')
        && off === sheet.includes('You write the English yourself, or keep a page in ASL only.');
      await sleep(GUARD_MS);
      await button(page, way).click();
      checks[`${name}Records`] = await seen(cue(page, 'Sign now', off ? 'Your video is recording.' : 'Your video is recording. We translate it after you stop.'));
      if (off) checks[`${name}PromisesNothing`] = !/we translate/i.test(await page.locator('main').innerText());
      await sleep(2_000);
      await button(page, STOP).click();
      const book = await savedBook(page);
      checks[`${name}Book`] = book.live === 'not_started' && book.hasVideo && book.wantsBatch === (off ? undefined : true);
      await page.context().close();
    }
  },

  /** "Busy" only when it is true: a person at the front of the line hears it after 20 seconds. */
  async waits(browser, checks) {
    const { page, live } = await openSign(browser, { canSkipTime: true });
    await pressStart(page);
    await say(page, WAITING(1));
    await page.clock.fastForward(17_000);
    checks.notBusyBefore20Seconds = await seen(button(page, RECORD_ONLY)) && await cue(page, 'Wait', 'Getting live translation ready.').isVisible();
    await page.clock.fastForward(4_000);
    checks.thenNext = await seen(cue(page, 'Wait', 'Live translation is busy. You are next.'));
    await say(page, WAITING(2));
    checks.placeTwo = await seen(cue(page, 'Wait', 'Live translation is busy. You are number 2 in line.'));
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
    checks.aClosedTabGivesItsSlotBack = await allEnded(page, live, 1);

    // Nobody touches anything any more. The recording is thrown away, and Start works again.
    await page.clock.fastForward(290_000);
    checks.untouched = await seen(cue(page, 'Ready', 'That took too long, so nothing was saved. Press Start when you are ready.')) && page.url().endsWith('/sign');
    await sleep(GUARD_MS);
    await pressStart(page);
    checks.startWorksAgain = await cue(page, 'Wait', 'Getting live translation ready.').isVisible();
  },

  async record(browser, checks) {
    const { page, asked } = await openRecord(browser);
    checks.asksNothing = await seen(cue(page, 'Ready'), 30_000) && !(await termsQuestion(page).isVisible());
    checks.saysWhatItIs = await page.getByRole('heading', { level: 1, name: 'Make a book without AI' }).isVisible()
      && await page.getByText('Your video stays on this device. You write the English yourself, or keep a page in ASL only.').isVisible();
    await button(page, 'Start').click();
    checks.beginsAtOnce = await seen(cue(page, 'Sign now', 'Your video is recording.'), 2_000) && await isLive(page) && await clock(page).isVisible();
    checks.noEnglishBox = await draft(page).count() === 0 && await page.getByText('Draft English by AI').count() === 0;
    await sleep(2_500);
    await button(page, STOP).click();
    await page.waitForURL(/\/check$/, { timeout: 30_000 });
    const book = await savedBook(page);
    checks.bookHasNoAi = book.noAi === true && book.wantsBatch === undefined && book.wantsSecond === undefined && book.hasVideo;
    checks.noRequestOutsideOurPages = asked.length > 3 && sentOut(asked).length === 0;
  },

  /** A story without AI on Check: nothing promises English from a machine, and a person makes the first page there or on the next step. */
  async recordToBook(browser, checks) {
    const { page, asked } = await openRecord(browser);
    await button(page, 'Start').click({ timeout: 30_000 });
    await cue(page, 'Sign now').waitFor({ timeout: 15_000 });
    await sleep(2_500);
    await button(page, STOP).click();
    await page.waitForURL(CHECK, { timeout: 30_000 });
    const id = bookId(page);
    checks.saysThatThereIsNoEnglish = await seen(says(page, 'This story has no English yet. Your video is saved.'), 30_000);
    checks.speaksOfNoAi = !/\bAI\b|IRIS|translat/i.test(await page.locator('main').innerText());
    await sleep(1_500); // time for a translation to start, if one could
    checks.asksNothing = !(await termsQuestion(page).isVisible()) && await silent(page)
      && await button(page, 'Translate the whole video').count() === 0 && await wayOn(page).count() === 0;
    await button(page, 'Something missing? Add a page').click();
    await page.getByLabel('What did you sign here?').fill('MOCKED: my own first page.');
    await button(page, 'Add this page').click();
    checks.theFirstPageIsMadeHere = await seen(pagesOf(page).getByText('MOCKED: my own first page.')) && await pagesOf(page).count() === 1;
    checks.itIsStored = await until(async () => {
      const [first] = (await savedBook(page)).list;
      return first?.byHand === true && first.approvedText === 'MOCKED: my own first page.' && first.irisText === '';
    });
    checks.stillSpeaksOfNoAi = !/\bAI\b|IRIS|translat/i.test(await page.locator('main').innerText());
    checks.nothingWasSent = asked.length > 3 && sentOut(asked).length === 0;

    // The student goes on without a page, and the first one is made together with the teacher.
    const { book } = await seedBook(page, { baseUrl: BASE_URL, pages: 0, book: { id: `${id}-2`, live: 'not_started', noAi: true } });
    await page.goto(`${BASE_URL}/book/${book.id}/check`);
    await page.getByRole('link', { name: 'Next: teacher review' }).click();
    checks.reviewSaysThatItIsEmpty = await seen(says(page, 'There is no English to check yet.'));
    await button(page, 'Something missing? Add a page').click();
    await page.getByLabel('What did the student sign here?').fill('MOCKED: a page made together.');
    await button(page, 'Add this page').click();
    checks.orOnTheNextStep = await until(async () => await page.getByLabel('English for page 1', { exact: true }).inputValue().catch(() => '') === 'MOCKED: a page made together.');
    checks.stillNothingWasSent = sentOut(asked).length === 0;
  },

  /** Picture, cue, clock and button in one window, and nothing moves while a person signs, not even for a sentence of 40 words. */
  async sizes(browser, checks) {
    for (const [width, height] of [[1366, 633], [1280, 595], [1440, 789], [1080, 740], [390, 664]]) {
      const { page } = await openSign(browser, { context: { viewport: { width, height } } });
      const at = `${width}x${height}`;
      const video = page.locator('video');
      await pressStart(page);
      const waiting = await video.boundingBox();
      await say(page, ADMITTED);
      await cue(page, 'Sign now').waitFor({ timeout: 15_000 });
      const boxes = await Promise.all([video, cue(page, 'Sign now'), clock(page), button(page, STOP)].map((l) => l.boundingBox()));
      checks[`${at} allInView`] = boxes.every((b) => b.y >= 0 && b.y + b.height <= height && b.x >= 0 && b.x + b.width <= width);
      checks[`${at} pictureKeepsItsPlace`] = JSON.stringify(waiting) === JSON.stringify(boxes[0]);
      checks[`${at} fourToThree`] = Math.abs(boxes[0].width / boxes[0].height - 4 / 3) < 0.01;
      if (at === '1366x633') checks.pictureIsLargeEnough = boxes[0].width >= 599.5 && boxes[0].height >= 449.5;
      const before = await layout(page);
      const toTop = () => page.evaluate(() => scrollTo(0, 0)); // on a phone the switch stands below the first screen
      const words = `MOCKED: ${Array.from({ length: 39 }, (_, i) => ['my', 'friend', 'said', 'that'][i % 4]).join(' ')}.`;
      await say(page, DELTA(`${STORY[0]} ${words}`));
      const line = draft(page).getByText(words, { exact: true });
      checks[`${at} fortyWordsMoveNothing`] = await seen(line) && await layout(page) === before;
      checks[`${at} wordsAreLarge`] = await line.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)) >= 28;
      await button(page, 'Hide the English while I sign').click();
      checks[`${at} canHideTheEnglish`] = await seen(page.getByText('The English is hidden. You will see it after you stop.')) && !(await line.isVisible())
        && await button(page, 'Show the English').isVisible() && (await toTop(), await layout(page) === before);
      await page.context().close();
    }
  },

  /** The camera, the network and the keyboard do what they want. */
  async trouble(browser, checks) {
    const { page, live } = await openSign(browser);
    const cutCamera = (el) => {
      const [track] = el.srcObject.getVideoTracks();
      track.stop();
      track.dispatchEvent(new Event('ended'));
    };
    const stopCamera = () => page.locator('video').evaluate(cutCamera);
    await cue(page, 'Ready').waitFor({ timeout: 30_000 });
    await stopCamera();
    const again = button(page, 'Try the camera again');
    checks.saysThatTheCameraStopped = await seen(cue(page, 'Camera needed')) && await seen(again) && !(await button(page, 'Start').isVisible());
    await again.click();
    await cue(page, 'Ready').waitFor({ timeout: 15_000 });

    // A key that is held down presses once.
    await button(page, 'Start').focus();
    for (let i = 0; i < 26; i++) { await page.keyboard.down('Enter'); await sleep(100); }
    await page.keyboard.up('Enter');
    checks.heldKeyPressesOnce = await cue(page, 'Wait').isVisible() && live.asked === 1;

    await say(page, ADMITTED);
    await cue(page, 'Sign now').waitFor({ timeout: 15_000 });
    await sleep(2_500);
    await page.context().setOffline(true);
    await stopCamera();
    await say(page, DONE(STORY.slice(0, 2)));
    checks.offlineSaysThatItIsSaved = await seen(page.getByRole('status').getByText('Your story is saved on this device.', { exact: true }), 20_000);
    await sleep(1_000);
    checks.offlineStaysHere = page.url() === `${BASE_URL}/sign`;
    checks.savedIsNotSaving = await cue(page, 'Finished').isVisible() && !(await cue(page, 'Saving').isVisible());
    await page.context().setOffline(false);
    const book = await savedBook(page);
    checks.opensWhenTheNetworkIsBack = page.url().endsWith('/check') && book.live === 'complete' && book.pages === 2;

    // The camera is gone, and the story does not fit on the device at first. It must not be lost.
    const full = await openSign(browser);
    await pressStart(full.page);
    await say(full.page, ADMITTED);
    await cue(full.page, 'Sign now').waitFor({ timeout: 15_000 });
    await sleep(2_500);
    await full.page.evaluate(() => {
      for (const name of ['put', 'add']) {
        const real = IDBObjectStore.prototype[name];
        IDBObjectStore.prototype[name] = function (...args) {
          if (window.mockLive.full !== false) throw new DOMException('MOCKED', 'QuotaExceededError');
          return real.apply(this, args);
        };
      }
    });
    await full.page.locator('video').evaluate(cutCamera);
    await say(full.page, DONE(STORY.slice(0, 2)));
    const save = button(full.page, 'Try saving again');
    checks.unsavedStoryComesBeforeTheCamera = await seen(save, 20_000) && await cue(full.page, 'Not saved yet').isVisible()
      && !(await button(full.page, 'Try the camera again').isVisible()) && !(await full.page.getByText('Each sentence becomes a page').isVisible());
    await full.page.evaluate(() => { window.mockLive.full = false; });
    await save.click();
    const kept = await savedBook(full.page);
    checks.savedAfterAll = kept.pages === 2 && kept.hasVideo;

    const short = await openSign(browser);
    await short.page.evaluate(() => { window.MediaRecorder = class extends window.MediaRecorder { set ondataavailable(_) { /* no picture yet */ } }; });
    await pressStart(short.page);
    await say(short.page, ADMITTED);
    await cue(short.page, 'Sign now').waitFor({ timeout: 15_000 });
    await sleep(GUARD_MS);
    await button(short.page, STOP).click();
    await say(short.page, DONE([]));
    checks.tooShort = await seen(cue(short.page, 'Ready', 'That was too short to save. Press Start and sign your story.')) && await seen(button(short.page, 'Start'));
  },

  async leaving(browser, checks) {
    const { page, live } = await openSign(browser);
    const library = page.getByRole('link', { name: 'SignStory', exact: true });
    const question = page.getByText('Leave now? This recording will be lost.');
    const dialogs = [];
    let answer = 'accept';
    page.on('dialog', (d) => { dialogs.push(d.type()); void d[answer](); });

    // Only waiting for a slot: nothing to lose, so nothing asks.
    await pressStart(page);
    await say(page, WAITING(2));
    await library.click();
    checks.waitingLeavesFreely = await page.waitForURL(`${BASE_URL}/`, { timeout: 15_000 }).then(() => true, () => false);
    checks.leavingEndsTheCall = await allEnded(page, live, 1);

    await page.getByRole('link', { name: 'Sign a story' }).click();
    await pressStart(page);
    // Cancel throws the recording away, and Start works again.
    await sleep(GUARD_MS);
    await button(page, 'Cancel').click();
    checks.cancelGoesBack = await seen(cue(page, 'Ready'));
    await sleep(GUARD_MS);
    await pressStart(page);
    await say(page, WAITING(1));
    // The cancelled call still talks. Only the new one counts.
    await page.evaluate((late) => late.forEach((e) => window.mockLive.say(e, -2)), [ADMITTED, ENDED]);
    await sleep(500);
    checks.cancelledCallIsIgnored = await cue(page, 'Wait').isVisible() && (await calls(page)).every((c) => c.sent.length === 0);
    await say(page, ADMITTED);
    await cue(page, 'Sign now').waitFor({ timeout: 15_000 });
    await say(page, ACTIVITY('signing'));
    await cue(page, 'Signing').waitFor({ timeout: 15_000 });

    await library.click();
    checks.linkAsksFirst = await seen(question) && page.url().endsWith('/sign');
    checks.focusOnStay = await hasFocus(button(page, 'Stay'));
    await button(page, 'Stay').click();
    checks.stayKeepsTheSession = await cue(page, 'Signing').isVisible() && !(await question.isVisible()) && await button(page, STOP).isVisible();
    checks.focusBackOnLink = await hasFocus(library);

    // Back to the Library stays inside the app, so the browser itself would not ask.
    await page.goBack({ timeout: 3_000 }).catch(() => { /* held, so it never finishes */ });
    checks.backAsksFirst = await seen(question, 5_000) && page.url().endsWith('/sign') && await cue(page, 'Signing').isVisible();
    await button(page, 'Stay').click({ timeout: 5_000 });

    answer = 'dismiss';
    checks.nothingAskedBefore = dialogs.length === 0;
    await page.reload({ timeout: 5_000 }).catch(() => { /* the person stayed, so the reload never happens */ });
    checks.reloadAsksFirst = dialogs.join() === 'beforeunload';
    checks.stillSigning = await cue(page, 'Signing').isVisible();

    answer = 'accept';
    await library.click();
    await button(page, 'Leave').click();
    checks.leaveLeaves = await page.waitForURL(`${BASE_URL}/`, { timeout: 15_000 }).then(() => true, () => false);
    checks.noBookFromALostRecording = await seen(page.getByText('No stories on this device yet.'));

    // Nobody gets stuck: once the question is on screen, Back leaves.
    await page.getByRole('link', { name: 'Sign a story' }).click();
    await pressStart(page);
    await say(page, ADMITTED);
    await cue(page, 'Sign now').waitFor({ timeout: 15_000 });
    await page.goBack({ timeout: 3_000 }).catch(() => { /* held */ });
    await question.waitFor({ timeout: 5_000 });
    await page.goBack({ timeout: 5_000 }).catch(() => { /* the check below tells */ });
    checks.secondBackLeaves = await until(async () => page.url() === `${BASE_URL}/`);
    checks.everyCallEnded = await allEnded(page, live, 4);
  },

  async blocked(browser, checks) {
    const { page } = await openSign(browser, { cameraBlocked: true });
    checks.saysCameraNeeded = await seen(cue(page, 'Camera needed'), 30_000);
    checks.cameraHelpText = /camera/i.test(await page.locator('main').getByRole('alert').innerText());
    checks.neverReady = !(await cue(page, 'Ready').isVisible()) && !(await button(page, 'Start').isVisible());
    const again = button(page, 'Try the camera again');
    const upload = page.getByRole('link', { name: 'Upload a signed video instead' });
    checks.bothWaysOut = await again.isVisible() && await upload.getAttribute('href') === '/upload';

    const before = await made(page);
    await again.click();
    await page.waitForFunction((n) => window.mockLive.count.cameras > n, before.cameras, { timeout: 15_000 });
    checks.stillBlockedStillHelps = await seen(cue(page, 'Camera needed')) && await again.isVisible();
    await page.evaluate(() => window.mockLive.allowCamera());
    await again.click();
    checks.allowedWithoutReload = await seen(cue(page, 'Ready')) && await seen(button(page, 'Start')) && !(await again.isVisible());
  },

  async limits(browser, checks) {
    const { page, live } = await openSign(browser, { canSkipTime: true });
    await pressStart(page);
    await say(page, WAITING(2));
    await page.clock.fastForward(90_000);
    checks.waitsUpToTheLimit = await seen(cue(page, 'Wait', 'Live translation is busy. You are number 2 in line.'));
    await page.clock.fastForward(15_000);
    checks.givesUpWaiting = await seen(cue(page, 'Live translation did not start', 'Waited too long for a free live slot.'));
    checks.hangsUp = await allEnded(page, live, 1);

    // At least 105 s are recorded. After 60 s more, at most 125 s of the 290 s are left: less than the 3 minutes of a story.
    await page.clock.fastForward(60_000);
    await button(page, RECORD_ONLY).click();
    await cue(page, 'Sign now').waitFor({ timeout: 15_000 });
    const left = await secondsLeft(page);
    checks.recordingLimitWins = left > 90 && left <= 125;
    await page.clock.fastForward((left - 14) * 1_000);
    checks.saysAlmostFull = await seen(page.getByText(/^Almost full: 0:\d\d left$/));
    checks.announcedOnce = (await page.locator('main').getByRole('status').filter({ hasText: /^1[45] seconds left\.$/ }).count()) === 1;
    await page.clock.fastForward(15_000);
    const book = await savedBook(page);
    checks.stopsByItselfAndSaves = book.live === 'not_started' && book.hasVideo;
    await openBook(page);
    checks.translatesByItself = await translatesByItself(page, live);
  },

  async sample(browser, checks) {
    const clip = { file: null };
    const { page, live } = await openSign(browser, { path: '/sample', clip, cameraBlocked: true, agree: false });
    await page.locator('h1').waitFor({ timeout: 30_000 });
    checks.asksInOnePress = await seen(sampleQuestion(page)) && await page.getByRole('checkbox').count() === 0 && await page.locator('video').count() === 0;
    await acceptSampleTerms(page);
    const problem = page.locator('main').getByRole('alert').getByText('The sample video could not be loaded.');
    checks.saysThatItCannotLoad = await seen(problem, 30_000);
    checks.bothWaysOn = await button(page, 'Try again').isVisible()
      && await page.getByRole('link', { name: 'Open your books' }).getAttribute('href') === '/' && !(await button(page, 'Start').isVisible());

    clip.file = makeClip();
    await button(page, 'Try again').click();
    checks.readyWithoutReload = await seen(cue(page, 'Ready', 'Press Start. Then the sample signer signs here.'), 30_000) && !(await problem.isVisible());
    checks.saysWhatItIs = await seen(page.getByText('Live translation is real. The signer is a computer-made avatar, not a person.'));
    const signer = page.getByLabel('The sample signer');
    let first;
    checks.showsAllOfTheFirstPicture = await until(async () => {
      first = await picture(signer);
      return isGround(first, 0) && !isGround(first, 8) && isGround(first, 15);
    });

    await pressStart(page);
    await say(page, WAITING(1));
    await sleep(1_500);
    checks.standsStillUntilTheStory = same(await picture(signer), first);
    await say(page, ADMITTED);
    checks.saysThatItStarts = await seen(cue(page, 'Watch now', 'IRIS 5 is reading the signing live.'));
    checks.plays = await until(async () => !same(await picture(signer), first));

    // Nobody presses anything any more.
    checks.stopsByItself = await seen(cue(page, 'Finishing'), 30_000);
    const last = await pictureOnScreen(page, signer);
    await sleep(1_000);
    checks.keepsTheLastPicture = !isBlack(last) && !looksLike(last, first) && !isGround(last, 8) && same(await pictureOnScreen(page, signer), last);
    await say(page, DONE(STORY.slice(0, 2)));
    const book = await savedBook(page);
    checks.bookIsMarked = book.sample === true && book.title === 'The Day Rocky Ran Away';
    checks.bookIsComplete = book.live === 'complete' && book.pages === 2 && book.hasVideo;
    checks.lastSignIsNotCutOff = book.storyMs >= 4_800 && book.storyMs < 15_000; // 4 s of the clip, and 0.9 s after it
    checks.callEnded = live.hungUp === 1;
    checks.neverAskedForACamera = (await made(page)).cameras === 0;

    await openBook(page);
    // The recording is compressed, so its colours are only close.
    const story = page.locator('video');
    const moveTo = (atEnd) => story.evaluate((el, end) => { el.pause(); el.currentTime = end ? el.duration : 0; }, atEnd);
    await until(() => story.evaluate((el) => el.readyState >= 2));
    await moveTo(false);
    checks.videoBeginsWithTheClip = await until(async () => same(await picture(story), first, 60));
    await moveTo(true);
    checks.videoEndsWithTheClip = await until(async () => looksLike(await picture(story), last));

    const label = says(page, 'Sample book. The signer is a computer-made avatar.');
    checks.labelOnTheBook = await seen(label);
    const at = `${BASE_URL}/book/${bookId(page)}`;
    for (const [check, url] of [['labelInReview', `${at}/review`], ['labelInWrite', `${at}/write`], ['labelInTheLibrary', BASE_URL]]) {
      await page.goto(url);
      checks[check] = await seen(label);
    }
    await page.goto(`${BASE_URL}/sign`);
    checks.theCameraIsAnotherQuestion = await seen(termsQuestion(page), 30_000) && (await made(page)).cameras === 0;
  },

  /** No translation comes, so the sample signer promises none either. */
  async sampleOff(browser, checks) {
    const { page, live } = await openSign(browser, { path: '/sample', clip: { file: makeClip() }, cameraBlocked: true });
    live.refuseWith = 'translation_off';
    await button(page, 'Start').click({ timeout: 30_000 });
    await cue(page, 'Live translation did not start', 'Translation is off right now.').waitFor({ timeout: 15_000 });
    const main = page.locator('main [data-kind="main"]');
    checks.oneNextStep = await main.count() === 1 && await main.innerText() === 'Open the sample book' && await main.getAttribute('href') === '/s/sample';
    checks.claimsNoTranslation = await page.getByText('The signer is a computer-made avatar, not a person.', { exact: true }).isVisible();
    await sleep(GUARD_MS);
    await button(page, WRITE_YOURSELF).click();
    checks.promisesNothing = await seen(cue(page, 'Watch now', 'Your video is recording.')) && !/we translate/i.test(await page.locator('main').innerText());
    const book = await savedBook(page);
    checks.bookWantsNothing = book.sample === true && book.live === 'not_started' && book.wantsBatch === undefined;
  },

  async sampleHidden(browser, checks) {
    const { page, live } = await openSign(browser, { path: '/sample', clip: { file: makeClip(8) }, cameraBlocked: true, canSkipTime: true });
    const signer = page.getByLabel('The sample signer');
    const signNow = cue(page, 'Watch now');

    // The person looks at another tab while they wait, and it is their turn before they are back.
    await pressStart(page);
    await say(page, WAITING(2));
    const first = await picture(signer);
    await setTab(page, 'hidden');
    await say(page, ADMITTED);
    await page.clock.fastForward(LIVE_TEXT_MS + 5_000);
    await sleep(1_000);
    checks.waitsForSomebodyToLook = !(await signNow.isVisible()) && (await calls(page))[0].sent.length === 0 && same(await picture(signer), first);
    await setTab(page, 'visible');
    checks.beginsThen = await seen(signNow) && (await calls(page))[0].sent.join() === 'slr.start' && await until(async () => !same(await picture(signer), first));

    // They leave again in the middle of the clip.
    await setTab(page, 'hidden');
    await sleep(500);
    const held = await picture(signer);
    await sleep(1_500);
    checks.holdsTheClip = !same(held, first) && same(await picture(signer), held) && await signNow.isVisible();
    await setTab(page, 'visible');
    checks.goesOn = await until(async () => !same(await picture(signer), held));
    await say(page, DELTA(STORY[0]));
    checks.liveEnglishAfterALongWait = await seen(draft(page).getByText(STORY[0], { exact: true }));
    checks.stopsByItself = await seen(cue(page, 'Finishing'), 30_000);
    const last = await picture(signer);
    await setTab(page, 'hidden');
    await setTab(page, 'visible');
    await sleep(1_000);
    checks.playsOnlyOnce = same(await picture(signer), last);
    await say(page, DONE(STORY.slice(0, 2)));
    const book = await savedBook(page);
    checks.bookIsComplete = book.sample === true && book.live === 'complete' && book.pages === 2;

    // They stay away until the time is up. A book would show little but a still picture.
    const unfinished = page.locator('main').getByRole('alert').getByText('The sample did not play to its end, so no book was made. Stay on this page while it plays.');
    /** The run is thrown away, who comes back reads why, and the sample can be tried again. */
    const givesUp = async () => {
      await setTab(page, 'visible');
      const said = await seen(unfinished) && !(await button(page, STOP).isVisible());
      await button(page, 'Try again').click({ timeout: 5_000 });
      return said && await seen(cue(page, 'Ready'), 30_000) && !(await unfinished.isVisible());
    };
    await page.goto(`${BASE_URL}/sample`);
    await pressStart(page);
    await say(page, ADMITTED);
    await signNow.waitFor({ timeout: 15_000 });
    await setTab(page, 'hidden');
    await page.clock.fastForward(180_000);
    checks.leftInTheMiddle = await allEnded(page, live, 2) && await givesUp();
    await sleep(GUARD_MS);

    await pressStart(page);
    await setTab(page, 'hidden');
    await say(page, ADMITTED);
    await page.clock.fastForward(100_000);
    checks.leftBeforeItBegan = await allEnded(page, live, 3) && await givesUp();
    await sleep(GUARD_MS);

    live.refuseWith = 429;
    await button(page, 'Start').click();
    await cue(page, 'Live translation did not start').waitFor({ timeout: 15_000 });
    await page.clock.fastForward(290_000);
    checks.nobodyChoseAWayOn = await givesUp();

    await page.goto(BASE_URL);
    const books = page.getByRole('region', { name: 'Your books on this device' });
    checks.onlyTheFinishedBook = await seen(books.getByRole('link').first()) && await books.getByRole('listitem').count() === 1;
  },

  async sampleBreaks(browser, checks) {
    const file = makeClip(8);
    // The rest of the file is slow to come, and is refused only when the clip plays. Refused earlier, it could already stop the loading.
    let breakOff;
    const clip = { file, breaksAt: Math.round(file.length * 0.7), breaksWhen: new Promise((resolve) => { breakOff = resolve; }) };
    const { page, live } = await openSign(browser, { path: '/sample', clip, cameraBlocked: true });
    await pressStart(page);
    await say(page, ADMITTED);
    checks.itHadBegun = await seen(cue(page, 'Watch now'));
    breakOff();
    checks.saysThatItCannotLoad = await seen(page.locator('main').getByRole('alert').getByText('The sample video could not be loaded.'), 60_000)
      && !(await button(page, STOP).isVisible());
    checks.callEnded = await allEnded(page, live, 1);
    await sleep(2_500); // a clip that has ended is followed by its book after 1.5 seconds
    checks.staysHere = page.url() === `${BASE_URL}/sample`;

    clip.breaksAt = undefined;
    await button(page, 'Try again').click({ timeout: 5_000 });
    checks.canBeTriedAgain = await seen(cue(page, 'Ready'), 30_000);
    await page.goto(BASE_URL);
    checks.noBookFromABrokenClip = await seen(page.getByText('No stories on this device yet.'));
  },
};

const only = process.env.SCENARIO?.split(',');
for (const name of only ?? []) if (!(name in SCENARIOS)) throw new Error(`No scenario called ${name}`); // running nothing must not look like a pass
let failed = false;
const browser = await chromium.launch({ headless: true, args: FAKE_CAMERA });
try {
  for (const [name, run] of Object.entries(SCENARIOS)) {
    if (only && !only.includes(name)) continue;
    const checks = {};
    let error;
    let screen; // what the status line said when it failed
    try {
      await run(browser, checks);
    } catch (e) {
      checks.completed = false;
      error = e instanceof Error ? `${e.name}: ${e.message.split('\n')[0]}` : 'unknown';
      screen = await browser.contexts()[0]?.pages()[0]?.locator('main').getByRole('status').first().innerText({ timeout: 2_000 }).catch(() => null);
    } finally {
      await Promise.all(browser.contexts().map((c) => c.close()));
    }
    console.log(JSON.stringify({ scenario: `MOCKED session: ${name} (fake camera, fake live service, no API)`, checks, error, screen }, null, 2));
    if (Object.values(checks).some((v) => v !== true)) failed = true;
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
