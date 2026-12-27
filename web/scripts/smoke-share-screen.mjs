// MOCKED smoke: the screen that shares a book, in every way it can go. The sentences are FIXTURES, not IRIS output, the clip shows
// nobody, and our server and the file store are answered here, so nothing goes online. Needs ffmpeg and a running app:
//   BASE_URL=http://localhost:3000 npm run smoke:share-screen
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { seedBook, stored, waitStored } from './lib/seed.mjs';

const BASE_URL = (process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
const BOOK = 'mocked-book';
const INK = 'I went to see my grandma on Saturday.';
const YES = { approved: true, authorCheck: 'yes' };
const PAGES = [{ ...YES, inkText: INK, myEnglish: INK }, YES, { ...YES, aslOnly: true }];
const APPROVED = { status: 'approved', authorNickname: 'Maya' };
const LINK = `${BASE_URL}/s/${'mocked'.padEnd(22, '0')}`;
const TICKS = ['This is my story and I want to share it.', "I have read the student's own sentences. (Teacher)", 'If the student is under 18, a parent or guardian agrees.'];
/** A text of the package that copies the video. It must not be in the app before somebody shares. */
const COPIER = 'Mediabunny';
const inPieces = await readFile(new URL('../src/lib/share/fixtures/in-pieces.mp4', import.meta.url));

const checks = {};
let step = 'start';
const browser = await chromium.launch();
const button = (page, name) => page.getByRole('button', { name, exact: true });
const seen = (locator, timeout = 5_000) => locator.waitFor({ timeout }).then(() => true, () => false);
const says = (page, text) => seen(page.getByText(text, { exact: true }).first());
const focused = (page) => page.evaluate(() => document.activeElement?.textContent?.trim() || document.activeElement?.parentElement?.textContent?.trim());
const boxNames = (body) => { const names = []; for (let at = 0; at + 8 <= body.length; at += body.readUInt32BE(at)) names.push(body.toString('latin1', at + 4, at + 8)); return names; };

/** Our server and the store. `net` says how they answer, and keeps what they got. */
async function answer(context, net) {
  net.sent = []; net.ended = []; net.uploads = 0;
  // The video goes up as a stream, which nobody can read from outside. So the page itself keeps what it sends.
  await context.addInitScript(() => {
    const send = window.fetch;
    window.fetch = (url, options) => {
      if (!(options?.body instanceof ReadableStream)) return send(url, options);
      const [sent, kept] = options.body.tee();
      window.sentFile = new Response(kept).blob();
      return send(url, { ...options, body: sent });
    };
  });
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  await context.route('**/*', (route) => {
    const request = route.request();
    if (request.url().startsWith(BASE_URL) || /^(data|blob):/.test(request.url())) return route.fallback();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': '*', 'access-control-allow-headers': '*' } });
    if (request.method() !== 'PUT') return route.abort();
    return (async () => {
      net.uploads++;
      await net.hold;
      return net.noUpload ? route.abort() : json(route, { url: 'https://mocked.example/video', downloadUrl: '', pathname: 'shares/x/video', contentType: 'video/mp4', contentDisposition: '' });
    })();
  });
  await context.route('**/api/blob/upload', (route) => (net.noUpload ? json(route, { error: { code: 'upload_failed', message: 'MOCKED' } }, 503)
    : json(route, { type: 'blob.generate-client-token', clientToken: 'vercel_blob_client_mocked_bW9ja2Vk' })));
  await context.route('**/api/share', (route) => {
    net.sent.push(route.request().postData());
    return net.refuse ? json(route, { error: { code: 'share_failed', message: 'MOCKED' } }, net.refuse)
      : json(route, { id: 'mocked'.padEnd(22, '0'), url: LINK, expiresAt: Date.now() + 7 * 86_400_000, revokeToken: 'mocked-token' });
  });
  await context.route('**/api/share/*', async (route) => {
    net.ended.push(route.request().postDataJSON()?.revokeToken);
    await net.holdEnd;
    return net.refuseEnd ? json(route, { error: { code: 'rate_limited', message: 'MOCKED' } }, net.refuseEnd) : json(route, { ok: true });
  });
}

async function visit(seed, act, net = {}) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 633 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  try {
    await answer(context, net);
    await seedBook(page, { baseUrl: BASE_URL, pages: PAGES, ...seed, book: { ...APPROVED, ...seed.book } });
    await page.goto(`${BASE_URL}/book/${BOOK}/share`);
    await page.getByRole('heading', { name: 'Share with family' }).waitFor({ timeout: 30_000 });
    await act(page, net);
    if (errors.length) throw new Error(`the page reports ${errors.length} errors: ${errors[0].slice(0, 100)}`);
  } finally { await context.close(); }
}
const tickAll = async (page) => { for (const box of await page.getByRole('checkbox').all()) await box.check(); };
const linkOf = (more = {}) => ({ id: 'mocked'.padEnd(22, '0'), url: LINK, expiresAt: Date.now() + 7 * 86_400_000, revokeToken: 'mocked-token', ...more });

const sentFile = async (page) => Buffer.from(await page.evaluate(async () => {
  const reader = new FileReader();
  reader.readAsDataURL(await window.sentFile);
  await new Promise((resolve) => { reader.onload = resolve; });
  return reader.result.split(',')[1];
}), 'base64');
const progress = (page) => page.getByRole('group', { name: 'Uploading the book for your family.' });

/** Puts an MP4 as Chrome records it in place of the clip. */
const useMp4 = (page) => page.evaluate(async ({ BOOK, bytes }) => {
  const db = await new Promise((res, rej) => { const q = indexedDB.open('signstory', 1); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  const tx = db.transaction(['books', 'videos'], 'readwrite');
  const get = tx.objectStore('books').get(BOOK);
  get.onsuccess = () => tx.objectStore('books').put({ ...get.result, recordingMime: 'video/mp4' });
  tx.objectStore('videos').put({ id: `${BOOK}-video`, mime: 'video/mp4', data: Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0)).buffer });
  await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
  db.close();
}, { BOOK, bytes: inPieces.toString('base64') });

/** What another tab writes while this one is open. */
const elsewhere = (page, book, first) => page.evaluate(async ({ BOOK, book, first }) => {
  const db = await new Promise((res, rej) => { const q = indexedDB.open('signstory', 1); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  const tx = db.transaction(['books', 'pages'], 'readwrite');
  const patch = (store, key, more) => { const get = tx.objectStore(store).get(key); get.onsuccess = () => tx.objectStore(store).put({ ...get.result, ...more }); };
  patch('books', BOOK, book);
  patch('pages', `${BOOK}-p1`, first);
  await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
  db.close();
}, { BOOK, book, first });
const comeBack = (page) => page.evaluate(() => { window.dispatchEvent(new Event('focus')); });

try {
  step = 'ticks and link';
  await visit({}, async (page, net) => {
    await useMp4(page);
    const scripts = [];
    page.on('response', (r) => { if (r.request().resourceType() === 'script') scripts.push(r.text().catch(() => '')); });
    const hasCopier = async () => (await Promise.all(scripts)).some((text) => text.includes(COPIER));
    await page.reload();
    await button(page, 'Share with family').click();
    checks.asksForAllThree = await says(page, 'Tick all three boxes first.') && await focused(page) === TICKS[0] && net.sent.length === 0;
    await page.getByLabel(TICKS[0]).check();
    await page.getByLabel(TICKS[1]).check();
    await button(page, 'Share with family').click();
    checks.goesToTheBoxThatIsMissing = await focused(page) === TICKS[2] && net.sent.length === 0;
    await page.getByLabel(TICKS[2]).check();
    checks.theReminderGoes = await page.getByText('Tick all three boxes first.').count() === 0;

    net.refuse = 500;
    await button(page, 'Share with family').click();
    checks.saysWhatWentWrong = await says(page, 'We could not create the link. Please try again.') && await page.getByRole('checkbox', { checked: true }).count() === 3;
    checks.noCopierBeforeSharing = scripts.length > 0 && !(await stored(page, 'books', BOOK)).share;
    net.refuse = undefined;
    await button(page, 'Share with family').click();
    await button(page, 'Copy link').waitFor();
    checks.focusOnTheLink = await focused(page).then((text) => text.startsWith('Copy link'));
    checks.copierCameWithTheShare = await hasCopier();
    const { share } = await waitStored(page, 'books', BOOK, {});
    checks.sentIsWhatWasShown = net.sent.at(-1) === JSON.stringify(share.book) && share.book.pages[0].ink === INK && share.book.pages[2].text === '';
    checks.onlyWhatThePagesShow = !/irisText|irisAgain|author(Check|Saw|Words|Used)|myEnglish|segmentIds/.test(net.sent.at(-1));
    const file = boxNames(await sentFile(page));
    checks.ordinaryMp4 = file.slice(0, 2).join() === 'ftyp,moov' && !file.includes('moof');
    checks.leadAfterwards = await says(page, 'This is what your family sees.') && await page.getByText('Nothing is online yet').count() === 0;

    const copy = page.locator('.share-sheet [data-kind="main"]');
    const width = (await copy.boundingBox()).width;
    await copy.click();
    checks.copies = await seen(button(page, 'Link copied')) && await page.evaluate(() => navigator.clipboard.readText()) === LINK;
    checks.keepsItsWidth = (await copy.boundingBox()).width === width;
    await page.waitForTimeout(4_300);
    checks.labelComesBack = await button(page, 'Copy link').isVisible();
    await page.reload();
    checks.linkIsThereAfterAReload = await seen(button(page, 'Copy link')) && await page.getByText('The book has changed').count() === 0;
  });
  step = 'no copier before';
  await visit({}, async (page) => {
    const loaded = await page.evaluate(async () => Promise.all([...document.scripts].filter((s) => s.src).map(async (s) => (await fetch(s.src)).text())));
    checks.noCopierBeforeSharing &&= loaded.length > 3 && !loaded.some((text) => text.includes(COPIER));
  });

  step = 'changed, then stopped';
  const old = { title: 'MOCKED: My Grandmother’s Garden', pages: [{ startMs: 0, endMs: 3_800, text: 'The old words.' }], videoMime: 'video/webm', authorNickname: 'Maya' };
  await visit({ book: { share: linkOf({ book: old }) } }, async (page, net) => {
    checks.saysThatItChanged = await says(page, 'The book has changed since you shared it. Stop sharing, then share it again.');
    await page.getByRole('link', { name: 'Open the book' }).click();
    checks.previewShowsWhatWasShared = await seen(page.getByRole('group', { name: 'Page 1 of 1' }).getByText('The old words.', { exact: true }));
    await button(page, 'Stop sharing').dblclick();
    checks.doubleClickStopsNothing = await says(page, 'Stop sharing? The family link will stop working.') && net.ended.length === 0;
    await page.waitForTimeout(400);
    await button(page, 'Keep sharing').click();
    checks.keepsSharing = await focused(page) === 'Stop sharing' && net.ended.length === 0;
    net.refuseEnd = 429;
    await page.keyboard.press('Enter');
    checks.theSafeAnswerHasTheFocus = await seen(button(page, 'Yes, stop sharing')) && await focused(page) === 'Keep sharing';
    await page.waitForTimeout(400);
    await button(page, 'Yes, stop sharing').click();
    checks.saysThatTheLinkStillWorks = await says(page, 'We could not stop sharing yet, so the link still works. Please try again later.') && await button(page, 'Copy link').isVisible();
    net.refuseEnd = undefined;
    await button(page, 'Yes, stop sharing').click();
    const GONE = 'The link stops working now. The video file can take a little longer to disappear.';
    checks.stops = await says(page, GONE) && await focused(page) === GONE && net.ended.join() === 'mocked-token,mocked-token';
    checks.asksAgain = await page.getByRole('checkbox', { checked: false }).count() === 3 && !(await stored(page, 'books', BOOK)).share;
  });

  step = 'upload fails';
  await visit({}, async (page, net) => {
    await tickAll(page);
    await button(page, 'Share with family').click();
    checks.failedUploadLeavesNoLink = await seen(page.getByText('We could not upload the video, so no link was made. Please try again.'), 30_000) && net.ended.length === 1;
  }, { noUpload: true });

  step = 'left halfway';
  let release;
  await visit({}, async (page, net) => {
    await tickAll(page);
    await button(page, 'Share with family').click();
    checks.saysThatItUploads = await seen(progress(page)) && await progress(page).evaluate((el) => el === document.activeElement);
    checks.ticksRestMeanwhile = await page.getByRole('checkbox', { disabled: true }).count() === 3;
    while (net.uploads === 0) await page.waitForTimeout(50);
    await page.getByRole('navigation', { name: 'Steps' }).getByRole('link', { name: /Review/ }).click();
    await page.waitForURL(/review/);
    for (let i = 0; i < 60 && net.ended.length === 0; i++) await page.waitForTimeout(50);
    release(); // the store answers after all
    await page.waitForTimeout(500);
    checks.leavingEndsTheLink = net.ended.length === 1 && !(await stored(page, 'books', BOOK)).share;
  }, { hold: new Promise((resolve) => { release = resolve; }) });

  step = 'busy in the preview';
  await visit({}, async (page) => {
    await tickAll(page);
    await button(page, 'Share with family').click();
    await progress(page).waitFor();
    await page.getByRole('link', { name: 'Open the book' }).click();
    const next = page.getByRole('button', { name: 'Next', exact: true });
    await next.focus();
    release();
    checks.theLinkDoesNotTakeTheFocusFromTheReader = await seen(button(page, 'Copy link')) && await next.evaluate((el) => el === document.activeElement);
  }, { hold: new Promise((resolve) => { release = resolve; }) });

  step = 'too long';
  await visit({ pages: [YES, { ...YES, irisText: 'a'.repeat(2_001) }] }, async (page, net) => {
    await tickAll(page);
    await button(page, 'Share with family').click();
    checks.saysWhichPageIsTooLong = await says(page, 'Page 2 is too long to share. Shorten it in Teacher review.') && net.sent.length === 0;
  });

  step = 'another tab';
  await visit({}, async (page, net) => {
    await tickAll(page);
    await elsewhere(page, { status: 'draft' }, { approved: false, approvedText: 'Words that no teacher has read.' });
    await button(page, 'Share with family').click();
    checks.sharesNothingWithoutApproval = await says(page, '1 page is not approved yet.') && net.sent.length === 0
      && (await stored(page, 'pages', `${BOOK}-p1`)).approvedText === 'Words that no teacher has read.';
  });
  await visit({}, async (page, net) => {
    await tickAll(page);
    await elsewhere(page, {}, { inkText: 'A new sentence.' });
    await button(page, 'Share with family').click();
    checks.asksToReadNewWords = await says(page, 'This book has changed in another window. Look at it again, then share it.') && await seen(page.locator('.share-sheet').getByText('A new sentence.'))
      && net.sent.length === 0 && await page.getByRole('checkbox', { checked: true }).count() === 0;
    const other = await page.context().newPage();
    await other.goto(page.url());
    await other.getByRole('checkbox').first().waitFor();
    await tickAll(other);
    await button(other, 'Share with family').click();
    await button(other, 'Copy link').waitFor();
    await comeBack(page);
    checks.showsTheLinkOfTheOtherTab = await seen(button(page, 'Copy link'));
    await button(page, 'Stop sharing').click();
    await page.waitForTimeout(400);
    await button(page, 'Yes, stop sharing').click();
    await page.getByRole('checkbox').first().waitFor();
    await comeBack(other);
    checks.noDeadLinkInTheOtherTab = await seen(other.getByRole('checkbox').first()) && await button(other, 'Copy link').count() === 0;
  });
  let letUpload;
  await visit({}, async (page, net) => {
    await tickAll(page);
    await button(page, 'Share with family').click();
    while (net.uploads === 0) await page.waitForTimeout(50);
    await elsewhere(page, { status: 'draft' }, { approved: false, approvedText: 'Typed during the upload.' });
    letUpload();
    checks.sharingKeepsWordsOfAnotherTab = await says(page, 'The book has changed since you shared it. Stop sharing, then share it again.')
      && (await stored(page, 'pages', `${BOOK}-p1`)).approvedText === 'Typed during the upload.' && !!(await stored(page, 'books', BOOK)).share;
  }, { hold: new Promise((resolve) => { letUpload = resolve; }) });

  let letBoth;
  await visit({}, async (page, net) => {
    await tickAll(page);
    await button(page, 'Share with family').click();
    while (net.uploads === 0) await page.waitForTimeout(50);
    await elsewhere(page, { share: linkOf({ id: 'other'.padEnd(22, '0'), revokeToken: 'other-token' }) }, {});
    letBoth();
    for (let i = 0; i < 100 && net.ended.length === 0; i++) await page.waitForTimeout(50);
    checks.oneLinkForOneBook = net.ended.join() === 'mocked-token' && (await stored(page, 'books', BOOK)).share.revokeToken === 'other-token'
      && await seen(button(page, 'Copy link'));
  }, { hold: new Promise((resolve) => { letBoth = resolve; }) });

  step = 'left while it stops';
  let letStop;
  await visit({ book: { share: linkOf() } }, async (page, net) => {
    await button(page, 'Stop sharing').click();
    await page.waitForTimeout(400);
    await button(page, 'Yes, stop sharing').click();
    while (net.ended.length === 0) await page.waitForTimeout(50);
    await page.getByRole('navigation', { name: 'Steps' }).getByRole('link', { name: /Review/ }).click();
    await page.waitForURL(/review/);
    letStop();
    for (let i = 0; i < 60 && (await stored(page, 'books', BOOK)).share; i++) await page.waitForTimeout(50);
    checks.aStoppedLinkIsNotInTheBook = !(await stored(page, 'books', BOOK)).share;
  }, { holdEnd: new Promise((resolve) => { letStop = resolve; }) });

  step = 'offline';
  await visit({ book: { share: linkOf() } }, async (page) => {
    await button(page, 'Stop sharing').click();
    await page.waitForTimeout(400);
    await page.context().unroute('**/api/share/*');
    await page.context().route('**/api/share/*', (route) => route.abort('internetdisconnected'));
    await button(page, 'Yes, stop sharing').click();
    checks.offlineStopSaysSo = await says(page, 'Could not reach the server.') && await button(page, 'Copy link').isVisible() && !!(await stored(page, 'books', BOOK)).share;
  });

  step = 'sample';
  await visit({ book: { sample: true, authorNickname: undefined } }, async (page) => {
    await page.goto(`${page.url()}#page-2`);
    await page.reload();
    const label = page.getByRole('group', { name: 'Page 2 of 3' });
    checks.sampleClaimsNoTeacher = await seen(label) && await label.getByText(/checked by a teacher/).count() === 0;
  });

  step = 'not yet';
  await visit({ book: { status: 'draft' }, pages: [YES, {}, {}] }, async (page) => {
    checks.waitsForTheTeacher = await says(page, '2 pages are not approved yet.') && await page.getByRole('checkbox').count() === 0
      && await seen(page.getByRole('link', { name: 'Open the book' })) && await page.getByText('A teacher checked the English.').count() === 0;
    await page.getByRole('link', { name: 'Next: teacher review' }).click();
    checks.leadsToReview = await page.waitForURL(/review/).then(() => true, () => false);
  });
  await visit({ book: { status: 'draft' }, pages: [] }, async (page) => {
    checks.emptyBookLeadsToCheck = await says(page, 'This book has no pages yet.') && await seen(page.getByRole('link', { name: 'Next: check the English' }));
  });

  step = 'one page, by keyboard';
  await visit({ pages: [{ ...YES, irisText: 'Hello.' }] }, async (page) => {
    const until = async (name) => { for (let i = 0; i < 40; i++) { await page.keyboard.press('Tab'); if ((await focused(page)).startsWith(name)) return; } throw new Error(`Tab never reaches ${name}`); };
    await until('Open the book');
    await page.keyboard.press('Enter');
    checks.previewOpensByKey = await seen(page.getByRole('group', { name: 'Page 1 of 1' }));
    for (const text of [TICKS[0], TICKS[2]]) { await until(text); await page.keyboard.press('Space'); }
    await until('Share with family');
    await page.keyboard.press('Enter');
    checks.sharesByKey = await seen(button(page, 'Copy link'));
    await page.keyboard.press('Enter');
    checks.copiesByKey = await seen(button(page, 'Link copied'));
  });
} catch (e) {
  checks.completed = false;
  console.log(`stopped at "${step}": ${e instanceof Error ? e.message.split('\n')[0] : e}`);
} finally { await browser.close(); }
const failed = Object.entries(checks).filter(([, ok]) => ok !== true).map(([name]) => name);
console.log(failed.length ? `MOCKED share screen: failed ${failed.join(', ')}` : `MOCKED share screen: ${Object.keys(checks).length} checks passed`);
process.exit(failed.length ? 1 : 0);
