// MOCKED: the student's own book, /book/[id]. What it says about its English, and the clip player, driven on the list "All pages".
// The clip has a time code, so a check sees which moment the picture shows.
import { FIXTURE, seedBook } from './seed.mjs';
import { SIZES, oneLap, pictureInView, playToEnd, secondPlayInMidSeek, sharedNames, tabTo } from './stageChecks.mjs';
import { shownMs } from './testClip.mjs';

const seen = (locator, timeout = 10_000) => locator.waitFor({ timeout }).then(() => true, () => false);
const PAGES = 6;
/** As seedBook cuts a clip of 12 seconds into six pages. */
const startOf = (n) => (n - 1) * 2_000;
const endOf = (n) => n * 2_000 - 200;
/** A clip that stops later than this shows the next sentence. */
const LATE_MS = 80;

/** Puts other data in place of a stored video. Without words the video is gone. */
const storeVideo = (page, id, words) => page.evaluate(async ({ id, words }) => {
  const db = await new Promise((res, rej) => { const q = indexedDB.open('signstory', 1); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  const tx = db.transaction('videos', 'readwrite');
  if (words) tx.objectStore('videos').put({ id, mime: 'video/webm', data: new TextEncoder().encode(words).buffer });
  else tx.objectStore('videos').delete(id);
  await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
  db.close();
}, { id, words });

/** Fills `checks` and `info`. `at(name)` says which part runs, for the message when one breaks off. */
export async function ownBookSteps(browser, BASE_URL, { checks, info, at }) {
  const context = await browser.newContext({ viewport: SIZES[0] });
  const page = await context.newPage();
  const button = (name) => page.getByRole('button', { name, exact: true });
  const group = (name) => page.getByRole('group', { name, exact: true });
  const says = (name, words) => seen(group(name).getByText(words, { exact: true }));
  const seed = (id, pages, book) => seedBook(page, { baseUrl: BASE_URL, book: { id, ...book }, pages });

  at('own-book-says-who-wrote-it');
  await seed('mixed', [{ approved: true }, { approved: true, approvedText: 'She had a garden.' }, {}]);
  await page.goto(`${BASE_URL}/book/mixed`);
  checks.saysAiDraftAndChecked = await says('Page 1 of 3', 'AI draft, checked by a teacher');
  checks.disclaimerUnderTheDraft = await says('Page 1 of 3', 'Draft English by AI, not an interpreter. It makes mistakes. ASL only.');
  await button('Page 2, in pencil').click();
  checks.saysWhatATeacherChanged = await says('Page 2 of 3', 'Changed and checked by a teacher');
  await button('Page 3, in pencil').click();
  checks.saysAiDraft = await says('Page 3 of 3', 'AI draft');
  await button('How this book was made').click();
  checks.countsTheChanges = await says('How this book was made', 'The teacher changed 1 of 3 AI drafts.');

  at('own-book-without-english');
  await seed('empty', [], { live: 'not_started' });
  await page.goto(`${BASE_URL}/book/empty`);
  checks.saysWhyThereIsNoEnglish = await seen(page.getByText('Live translation did not start, so this story has no English yet. Your video is saved.', { exact: true }))
    && await seen(page.getByRole('link', { name: 'Next: check the English' })) && await seen(button('Play the whole story'));

  at('stage-seed');
  const approved = Array.from({ length: PAGES }, () => ({ approved: true }));
  for (const [id, words] of [['no-video', null], ['broken-video', 'These are words, not a video.']]) {
    await seed(id, approved);
    await storeVideo(page, `${id}-video`, words);
  }
  await seed('stage', approved);
  const list = page.locator('.reader-list');
  const allPages = list.getByText('All pages', { exact: true });
  const openStage = async () => {
    await page.goto(`${BASE_URL}/book/stage`);
    await button('Play page 1 here').waitFor({ timeout: 15_000 });
  };

  at('stage-end');
  await openStage();
  await allPages.click();
  const video = page.locator('video');
  checks.nothingOnThePicture = await video.evaluate((v) => !v.controls && v.muted && v.playsInline);
  info.buttonsWithTheSameName = await sharedNames(page);
  checks.buttonNamesDiffer = info.buttonsWithTheSameName === 0;
  info.stopsAfterItsEndMs = [];
  info.pictureAfterItsEndMs = [];
  info.pictureInView = [];
  for (const [n, size] of [[2, SIZES[0]], [4, SIZES[0]], [6, SIZES.at(-1)]]) {
    await page.setViewportSize(size);
    info.stopsAfterItsEndMs.push(Math.round((await playToEnd(page, n)) - endOf(n)));
    info.pictureAfterItsEndMs.push(Math.round((await shownMs(video)) - endOf(n)));
    info.pictureInView.push(await pictureInView(page));
  }
  checks.stopsAtItsEnd = info.stopsAfterItsEndMs.every((ms) => ms >= 0 && ms <= LATE_MS)
    && info.pictureAfterItsEndMs.every((ms) => Math.abs(ms) <= LATE_MS);
  checks.aPressInTheListBringsThePictureIntoView = info.pictureInView.every((part) => part >= 0.9);

  at('stage-newest-wins');
  await page.setViewportSize(SIZES[0]);
  const wins = [];
  for (const first of [2, 5]) { // page 2 is still to be turned to, and page 5 stands on the stage by then
    const second = first === 2 ? 5 : 3;
    const race = await secondPlayInMidSeek(page, first, second);
    wins.push(race.midSeek && race.earliestMs > startOf(second) - 1 && race.stoppedMs >= endOf(second) && race.stoppedMs <= endOf(second) + LATE_MS);
  }
  checks.newestPlayWins = wins.every(Boolean);

  at('stage-repeat');
  await button('Loop').click();
  const lap = await oneLap(page, 4);
  checks.repeatsFromItsOwnStart = lap.earliestMs > startOf(4) - 1 && lap.latestMs <= endOf(4) + LATE_MS && Math.abs(lap.againMs - startOf(4)) < 1
    && await seen(button('Playing page 4'), 2_000);
  await button('Loop').click();
  checks.stopsWithoutRepeat = await seen(button('Play page 4'));

  at('stage-slow');
  const speeds = [];
  const speed = async () => speeds.push(await video.evaluate((v) => v.playbackRate));
  await button('Slow').click();
  await speed();
  for (const n of [1, 5]) {
    await button(`Play page ${n}`).click();
    await button(`Playing page ${n}`).waitFor();
    await speed();
  }
  await button('Slow').click();
  await speed();
  checks.slowIsHalfSpeedAndStays = speeds.join() === '0.5,0.5,0.5,1';

  at('stage-words');
  const sentence = list.getByText(FIXTURE[3], { exact: true });
  const firstWord = { position: { x: 5, y: 14 } };
  await sentence.click(firstWord);
  checks.tapOnTheWordsPlays = await seen(button('Playing page 4'), 5_000);
  await seen(button('Play page 4'));
  await sentence.dblclick(firstWord);
  checks.wordCanBeMarked = (await page.evaluate(() => getSelection().toString().trim())) === 'A';

  at('stage-keyboard');
  await openStage();
  const byKey = [];
  const byTab = async (name, key, result) => { byKey.push(await tabTo(page, name)); await page.keyboard.press(key); byKey.push(await seen(result, 5_000)); };
  const on = (name) => page.getByRole('button', { name, exact: true, pressed: true });
  await byTab('Play page 1 here', 'Enter', button('Pause page 1'));
  await page.keyboard.press('Space');
  byKey.push(await seen(button('Play page 1 here'), 5_000));
  await byTab('Start page 1 again', 'Enter', button('Pause page 1'));
  await byTab('Slow', 'Space', on('Slow'));
  await byTab('Loop', 'Enter', on('Loop'));
  await byTab('All pages', 'Enter', button('Play page 6'));
  for (let n = 2; n <= PAGES; n++) await byTab(`Play page ${n}`, n % 2 ? 'Enter' : 'Space', button(`Playing page ${n}`));
  checks.worksByKeyboard = byKey.every(Boolean);

  at('stage-without-a-video');
  const MESSAGES = {
    'no-video': 'The video for this story is not on this device.',
    'broken-video': 'This browser cannot play the video. Try Chrome or Edge.',
  };
  const reasons = [];
  const wordsStay = [];
  for (const [id, message] of Object.entries(MESSAGES)) {
    for (const [screen, rows] of [['', '.reader-list li'], ['/review', 'li[data-page]']]) {
      await page.goto(`${BASE_URL}/book/${id}${screen}`);
      reasons.push(await seen(page.getByText(message, { exact: true })) && (await page.getByRole('button', { name: /^Play/, includeHidden: true }).count()) === 0);
      const words = await page.locator(rows).evaluateAll((items) => items.map((li) => li.querySelector('textarea')?.value ?? li.textContent));
      wordsStay.push(words.length === PAGES && words.every((line, i) => line.includes(FIXTURE[i])));
    }
  }
  checks.saysWhyThereIsNoPicture = reasons.every(Boolean);
  checks.wordsStayWithoutPicture = wordsStay.every(Boolean);
  await context.close();
}
