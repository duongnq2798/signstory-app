// MOCKED smoke of Write: FIXTURE sentences (not IRIS output) and a synthetic clip in a fresh browser. Nothing leaves the app, nothing costs credit.
//   BASE_URL=http://localhost:3000 npm run smoke:write        needs a running server, and ffmpeg on the PATH
import { chromium } from 'playwright';
import { FIXTURE, seedBook, stored, waitStored } from './lib/seed.mjs';
import { tabTo } from './lib/stageChecks.mjs';
import { shownMs } from './lib/testClip.mjs';

const BASE_URL = (process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
const checks = {};
const info = {};
let step = 'start';
const DRAFT = FIXTURE[0];
const MINE = 'On Saturday I went to see my grandma.';
const YES = { approved: true };

const browser = await chromium.launch();
/** A fresh browser with one book, opened on Write. `more`: what differs from a laptop. */
async function open(pages, { at = '', more = {}, book = {}, path = 'write' } = {}) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 633 }, ...more });
  const page = await context.newPage();
  page.on('pageerror', (e) => { checks.noErrors = false; info.error = e.message; });
  await seedBook(page, { baseUrl: BASE_URL, pages, book });
  await page.goto(`${BASE_URL}/book/mocked-book/${path}${at}`);
  await page.getByRole('heading', { level: 1, name: 'Write it in your own words' }).waitFor({ timeout: 20_000 });
  const button = (name) => page.getByRole('button', { name, exact: true });
  return {
    page, button, field: page.locator('textarea'), leaf: page.locator('[data-page]'),
    sees: (text) => page.getByText(text, { exact: true }).waitFor({ timeout: 5_000 }).then(() => true, () => false),
    close: () => context.close(),
  };
}
/** A press in the first 300 ms after a button got its meaning counts for nothing. */
const LATE_MS = 400;
const focus = (page) => page.evaluate(() => document.activeElement?.textContent?.trim() || document.activeElement?.nodeName);

/** Presses the button in the page and watches every frame until nothing moves. */
const timeSwap = (button) => button.evaluate(async (el) => {
  const from = performance.now();
  el.click();
  await new Promise(requestAnimationFrame);
  let ms = 0;
  let moved = false;
  while (document.querySelector('.to-ink')?.dataset.moving !== undefined) {
    moved = true;
    await new Promise(requestAnimationFrame);
    ms = performance.now() - from;
  }
  return { moved, ms: Math.round(ms) };
});

try {
  checks.noErrors = true;

  step = 'cover';
  let s = await open([YES, YES, {}]);
  checks.covered = await s.sees('The English is covered until you write.') && !(await s.page.getByText(DRAFT).isVisible());
  checks.onlyTheInkButtonIsFilled = (await s.page.locator('[data-kind="main"]').count()) === 0 && (await s.page.locator('[data-kind="ink"]').count()) === 1;
  await s.page.waitForTimeout(LATE_MS);
  await s.button('Write it in my book').click();
  checks.asksForWords = await s.sees('Write a few words first.') && (await focus(s.page)) !== 'BODY';
  await s.button('Show it now').click();
  checks.shown = await s.sees(DRAFT) && (await stored(s.page, 'pages', 'mocked-book-p1')).inkText === undefined;

  step = 'looks-again';
  await s.button('Next page').click();
  await s.field.pressSequentially('She had');
  await s.button('Play page 2 here').click();
  await s.button('Pause page 2').waitFor();
  await s.page.waitForTimeout(900);
  checks.staysCoveredWhileWriting = await s.page.locator('[data-covered]').count() === 1;
  await s.button('Pause page 2').click();
  await s.field.fill('');
  await s.button('Previous page').click();
  await s.button('Show it now').click();

  step = 'ink';
  await s.field.fill(MINE);
  await waitStored(s.page, 'pages', 'mocked-book-p1', { myEnglish: MINE });
  checks.saysSaved = await s.sees('Saved.');
  await s.button('Play page 1 here').click();
  await s.button('Pause page 1').waitFor();
  const swap = await timeSwap(s.button('Write it in my book'));
  info.swapMs = swap.ms;
  checks.swapIsSeenAndShort = swap.moved && swap.ms < 600;
  checks.clipPausesFirst = await s.page.locator('video').evaluate((v) => v.paused);
  await waitStored(s.page, 'pages', 'mocked-book-p1', { inkText: MINE, approvedText: DRAFT, approved: true });
  checks.inkStands = await s.leaf.getByText(MINE).isVisible() && await s.sees("The student's own English") && await s.sees('1 of 3 pages are in ink.');
  checks.threadIsBlack = (await s.page.locator('[data-slip] .cover-field > i').first().getAttribute('data-voice')) === 'ink';

  step = 'update';
  await s.field.fill(`${MINE} It was hot.`);
  await s.page.waitForTimeout(LATE_MS);
  await s.button('Update my page').click();
  await waitStored(s.page, 'pages', 'mocked-book-p1', { inkText: `${MINE} It was hot.` });

  step = 'double-press';
  await s.field.fill(MINE);
  await s.page.waitForTimeout(LATE_MS);
  await s.button('Update my page').dblclick();
  await s.page.waitForTimeout(LATE_MS);
  checks.doublePressWritesOnce = (await stored(s.page, 'pages', 'mocked-book-p1')).inkText === MINE;

  step = 'back-to-pencil';
  await s.button('Back to pencil').click();
  await waitStored(s.page, 'pages', 'mocked-book-p1', { inkText: undefined, myEnglish: MINE });
  checks.pencilIsBack = await s.sees(DRAFT) && (await s.field.inputValue()) === MINE;

  step = 'compare';
  await s.button('Compare').click();
  const mine = s.page.getByRole('region', { name: 'What you wrote' });
  const checked = s.page.getByRole('region', { name: 'The checked English' });
  checks.sharedWordsAreMarked = (await mine.locator('mark').count()) > 0 && (await checked.locator('mark').count()) > 0
    && await s.sees('Highlighted words are in both. The rest is your own choice, not a mistake.');
  const words = (await s.page.locator('main').innerText()).replace('not a mistake', '').replace('It makes mistakes', '');
  checks.nothingIsMarkedAsWrong = !/%|\bscore|\bwrong|\bcorrect|\bmistake|\bmissing/i.test(words);
  await s.field.press('End');
  await s.field.pressSequentially(' ');
  checks.typingClosesCompare = (await mine.count()) === 0;

  step = 'turn';
  await s.field.fill('Words that have just been typed');
  await s.button('Next page').click();
  checks.turned = await s.sees('Page 2 of 3') && (await s.field.inputValue()) === '' && s.page.url().endsWith('#page-2');
  await waitStored(s.page, 'pages', 'mocked-book-p1', { myEnglish: 'Words that have just been typed' });
  await s.page.waitForTimeout(600);
  info.clipOfPage2Ms = await shownMs(s.page.locator('video'));
  checks.clipFollows = Math.abs(info.clipOfPage2Ms - 4_000) < 100;
  await s.close();

  step = 'reload-while-typing';
  s = await open([YES, {}], { at: '#page-2' });
  await s.field.pressSequentially('My grandma has a gar', { delay: 15 });
  await s.page.reload();
  await s.field.waitFor();
  checks.wordsSurviveReload = (await s.field.inputValue()) === 'My grandma has a gar' && await s.sees('Page 2 of 2');
  await s.field.press('End');
  await s.field.pressSequentially('den', { delay: 15 });
  await s.page.goto(`${BASE_URL}/`);
  await s.page.goto(`${BASE_URL}/book/mocked-book/write`); // another page of the book
  await waitStored(s.page, 'pages', 'mocked-book-p2', { myEnglish: 'My grandma has a garden' });
  await s.button('Next page').click();
  checks.wordsSurviveLeaving = (await s.field.inputValue()) === 'My grandma has a garden';
  await s.button('Compare').click();
  checks.waitsForTheTeacher = await s.sees('Your teacher checks this page first. Your writing is saved.');
  await s.field.fill('');
  await waitStored(s.page, 'pages', 'mocked-book-p2', { myEnglish: undefined });
  await s.close();

  step = 'asl';
  s = await open([{ aslOnly: true, irisText: '', approvedText: '', byHand: true, ...YES }]);
  checks.saysAsl = await s.sees('This page is told in ASL.');
  await s.button('Write English for it').click();
  await s.page.keyboard.type(MINE);
  await s.page.waitForTimeout(LATE_MS);
  await s.button('Write it in my book').click();
  const page = await waitStored(s.page, 'pages', 'mocked-book-p1', { inkText: MINE });
  checks.englishForAsl = !page.aslOnly && page.approvedText === MINE && page.approved === false && await s.leaf.getByText(MINE).isVisible();
  await s.close();

  step = 'one-page';
  s = await open([{ ...YES, irisText: 'Hello.' }], { path: 'practice' });
  checks.oldAddressLeadsHere = new URL(s.page.url()).pathname.endsWith('/write');
  checks.onePageHasNoPager = (await s.button('Next page').count()) === 0;
  await s.field.fill('Hi!');
  await s.page.waitForTimeout(LATE_MS);
  await s.button('Write it in my book').click();
  checks.onePageInInk = await s.sees('1 of 1 page is in ink.');
  await s.page.getByRole('link', { name: 'Next: share with family' }).waitFor();
  await s.close();

  step = 'no-pages';
  s = await open(0);
  checks.noPages = await s.page.getByRole('link', { name: 'Next: check the English' }).isVisible() && (await s.field.count()) === 0;
  await s.close();

  step = 'two-tabs';
  s = await open([YES, YES]);
  const other = await s.page.context().newPage();
  await other.goto(`${BASE_URL}/book/mocked-book/write#page-2`);
  await other.locator('textarea').fill('She has a big garden.');
  await other.waitForTimeout(LATE_MS);
  await other.getByRole('button', { name: 'Write it in my book' }).click();
  await waitStored(other, 'pages', 'mocked-book-p2', { inkText: 'She has a big garden.' });
  await s.page.evaluate(() => window.dispatchEvent(new Event('focus'))); // headless tabs all think that they have it
  await s.sees('1 of 2 pages are in ink.');
  await s.field.fill(MINE);
  await waitStored(s.page, 'pages', 'mocked-book-p1', { myEnglish: MINE });
  checks.twoTabsKeepBothPages = (await stored(s.page, 'pages', 'mocked-book-p2')).inkText === 'She has a big garden.';
  await s.close();

  step = 'less-motion';
  s = await open([YES], { more: { reducedMotion: 'reduce' } });
  await s.field.fill(MINE);
  await s.page.waitForTimeout(800);
  checks.atOnceWithLessMotion = !(await timeSwap(s.button('Write it in my book'))).moved && await s.leaf.getByText(MINE).isVisible();
  await s.close();

  step = 'keyboard';
  s = await open([YES, YES]);
  const { keyboard } = s.page;
  checks.keyboard = await tabTo(s.page, 'Show it now');
  await keyboard.press('Enter');
  checks.focusGoesToThePage = (await focus(s.page)).includes(DRAFT);
  await keyboard.press('Tab');
  await keyboard.type(MINE);
  await keyboard.press('Tab');
  await s.page.waitForTimeout(LATE_MS);
  await keyboard.press('Enter');
  await waitStored(s.page, 'pages', 'mocked-book-p1', { inkText: MINE });
  await s.page.waitForTimeout(700);
  checks.focusStaysOnTheButton = (await focus(s.page)).includes('Back to pencil');
  await keyboard.press('Enter');
  await waitStored(s.page, 'pages', 'mocked-book-p1', { inkText: undefined });
  await keyboard.press('Tab');
  await keyboard.press('Enter');
  checks.keyboardCompares = await s.sees('What you wrote');
  checks.keyboard &&= await tabTo(s.page, 'Next page');
  await keyboard.press('Enter');
  checks.focusStaysAtTheEnd = await s.sees('Page 2 of 2') && (await focus(s.page)) === 'Next page';
  await s.close();
} catch (e) {
  checks.completed = false;
  info.failedStep = step;
  info.error = e instanceof Error ? e.message.split('\n')[0] : 'unknown';
} finally {
  await browser.close();
}
console.log(JSON.stringify({ scenario: 'MOCKED write (fixture sentences, no API)', checks, info }, null, 2));
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
