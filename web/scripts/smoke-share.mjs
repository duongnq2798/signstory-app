// REAL smoke (Vercel Blob; no Sign-Speak cost) with MOCKED fixture content: seeds an APPROVED book whose
// sentences are fixtures (not IRIS output) and a synthetic video, leaves one share halfway and finds nothing online, then shares it
// for real, opens the family page at 375x812, in two far-apart time zones and in WebKit (WEBKIT_PATH names another copy of it), plays its clips at four window sizes, blocks the video and
// lets it through again, edits after sharing, revokes, and checks the bad-link page and the cron route.
// Requires a running server: node --env-file=.env.local scripts/smoke-share.mjs
// Prints check names with true/false, statuses and counts only. Never sentence text, URLs, ids or tokens.
import { chromium, webkit } from 'playwright';
import { SIZES, pictureInView, sharedNames } from './lib/stageChecks.mjs';
import { seedBook } from './lib/seed.mjs';
import { makeTestClip } from './lib/testClip.mjs';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';
const BOOK = 'mocked-share-book';
const TITLE = 'MOCKED: The lost dog';
const FIXTURE = ['My dog ran away.', 'I look everywhere.', 'The park.', 'Then I found him.'];
const EDITED = 'I looked everywhere for him.';
const NO_LONGER = 'This book is no longer shared';
const SHARE_PATH = /\/s\/([A-Za-z0-9_-]{22})$/;
// 25 hours apart, so the two never share a date: a date formatted on the server is wrong in at least one of them.
const FAR_ZONES = ['Pacific/Kiritimati', 'Pacific/Pago_Pago'];

const PAGE_MS = 2_000;
/** What the student's browser holds: an MP4 in pieces, as Chrome records it. Four pages of two seconds each. */
const clip = await makeTestClip(8, { mp4: true });

async function seed(page) {
  await seedBook(page, {
    baseUrl: BASE_URL, seconds: 8,
    book: { id: BOOK, title: TITLE, status: 'approved', videoId: 'mocked-share-video', recordingMime: 'video/mp4' },
    pages: FIXTURE.map((irisText, i) => ({ id: `mocked-sp${i}`, irisText, startMs: i * PAGE_MS, endMs: i * PAGE_MS + 1_000, approved: true })),
  });
  await page.evaluate(async (bytes) => {
    const db = await new Promise((res, rej) => { const q = indexedDB.open('signstory', 1); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    const tx = db.transaction('videos', 'readwrite');
    tx.objectStore('videos').put({ id: 'mocked-share-video', mime: 'video/mp4', data: Uint8Array.from(atob(bytes), (c) => c.charCodeAt(0)).buffer });
    await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
    db.close();
  }, clip.toString('base64'));
}

/** The boxes of an MP4 from the front, its length in seconds, and how many pictures it holds. */
function readMp4(data) {
  const names = [];
  for (let at = 0; at + 8 <= data.length; at += data.readUInt32BE(at)) names.push(data.toString('latin1', at + 4, at + 8));
  const field = (box, offset) => { const at = data.indexOf(box, 0, 'latin1'); return at < 0 ? NaN : data.readUInt32BE(at + 4 + offset); };
  return { names, seconds: field('mvhd', 16) / field('mvhd', 12), pictures: field('stsz', 8) };
}
/** Page 3 shows and plays its own two seconds, in the browser that opens the link. */
async function page3Plays(browser, url) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 633 } });
  try {
    const page = await context.newPage();
    await page.goto(`${url}#page-3`);
    await page.locator('#page-3 [data-ready]').waitFor({ timeout: 30_000 });
    const video = page.locator('video');
    const first = await video.evaluate((v) => v.currentTime * 1000);
    await page.getByRole('button', { name: 'Play page 3 here', exact: true }).click();
    await page.getByRole('button', { name: 'Pause page 3', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Play page 3 here', exact: true }).waitFor({ timeout: 15_000 });
    const last = await video.evaluate((v) => v.currentTime * 1000);
    const start = 2 * PAGE_MS;
    return first >= start - 300 && first <= start + 100 && last >= start + 1_000 && last <= start + PAGE_MS;
  } finally { await context.close(); }
}

const openBook = (page) => page.getByRole('link', { name: 'Open the book' }).click();
/** Turns to page n, and waits until its first picture is there. */
async function turnTo(page, n) {
  await page.evaluate((hash) => { location.hash = hash; }, `#page-${n}`);
  await page.locator(`#page-${n} [data-ready]`).waitFor();
}
/** The smallest part of the picture in view, from 0 to 1, after a turn to each page at each size. */
async function leastPicture(page, pages) {
  let least = 1;
  for (const size of SIZES) {
    await page.setViewportSize(size);
    await turnTo(page, 1);
    await page.evaluate(() => scrollTo(0, 0));
    for (let n = 1; n <= pages; n++) {
      if (n > 1) await page.getByRole('button', { name: 'Next', exact: true }).click();
      await page.locator(`#page-${n} [data-ready]`).waitFor();
      await page.waitForTimeout(400); // the page has turned
      least = Math.min(least, await pictureInView(page));
    }
  }
  return least;
}
/** On two laptops: every button under the picture can be pressed without scrolling. */
async function buttonsFitLaptops(page) {
  let fits = true;
  for (const [width, height] of [[1366, 633], [1280, 577]]) {
    await page.setViewportSize({ width, height });
    fits = await page.evaluate(() => {
      scrollTo(0, 0);
      return [...document.querySelectorAll('.reader-clip button')].every((b) => b.getBoundingClientRect().bottom <= innerHeight);
    }) && fits;
  }
  return fits;
}
const seen = (locator, timeout = 10_000) => locator.waitFor({ timeout }).then(() => true, () => false);

/** Reads the book's `share` field from IndexedDB (kept inside the page, never printed). */
const readShareField = (page) => page.evaluate(async (BOOK) => {
  const db = await new Promise((res, rej) => { const q = indexedDB.open('signstory', 1); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  try {
    const v = await new Promise((res, rej) => { const r = db.transaction('books').objectStore('books').get(BOOK); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    return v?.share ? { id: v.share.id, revokeToken: v.share.revokeToken, expiresAt: v.share.expiresAt } : null;
  } finally { db.close(); }
}, BOOK);

async function waitStored(page, store, key, field, expected) {
  // Not waitForFunction: it takes the promise of an async condition for a yes, so it never waits.
  const end = Date.now() + 5_000;
  while (!(await page.evaluate(async ({ store, key, field, expected }) => {
    const db = await new Promise((res, rej) => { const q = indexedDB.open('signstory', 1); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    try {
      const v = await new Promise((res, rej) => { const r = db.transaction(store).objectStore(store).get(key); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      return v?.[field] === expected;
    } finally { db.close(); }
  }, { store, key, field, expected }))) {
    if (Date.now() > end) throw new Error(`${store}/${key} does not hold the expected ${field}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

const checks = {};
const info = {};
let step = 'launch';
let cleanup = 'none';
let sharedPath = null;
/** The token that ends each link of this run, until the link is known to be gone. The app keeps it only when everything went well. */
const online = new Map();
const uploads = [];
// HOST_RULES='MAP vercel.com <address>' is for a network where an upload to the store crawls.
const browser = await chromium.launch({ headless: true, args: process.env.HOST_RULES ? [`--host-resolver-rules=${process.env.HOST_RULES}`] : [] });
try {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  step = 'seed';
  await seed(page);

  page.on('response', async (res) => {
    if (res.request().method() !== 'POST' || new URL(res.url()).pathname !== '/api/share' || !res.ok()) return;
    const link = await res.json().catch(() => null);
    if (link) online.set(link.id, link.revokeToken);
  });
  // Where the upload is, without an address: the status of our token route and of the store.
  page.on('requestfinished', async (req) => { if (/blob/.test(req.url())) uploads.push(`${req.method()} ${(await req.response())?.status()}`); });
  page.on('requestfailed', (req) => { if (/blob/.test(req.url())) uploads.push(`${req.method()} failed`); });

  step = 'share-panel';
  await page.goto(`${BASE_URL}/book/${BOOK}/share`);
  const shareBtn = page.getByRole('button', { name: 'Share with family' });
  await shareBtn.waitFor({ timeout: 25_000 });
  for (const box of await page.getByRole('checkbox').all()) await box.check();

  step = 'leave-halfway';
  const linkMade = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/share', { timeout: 30_000 });
  const uploadBegun = page.waitForRequest((r) => r.method() === 'PUT' && new URL(r.url()).hostname === 'vercel.com', { timeout: 60_000 });
  await shareBtn.click();
  const half = await (await linkMade).json();
  await uploadBegun;
  await page.goto('about:blank');
  const reader = await browser.newContext();
  try {
    const rp = await reader.newPage();
    checks.leftHalfwayIsNotOnline = false;
    for (const end = Date.now() + 20_000; Date.now() < end && !checks.leftHalfwayIsNotOnline;) {
      await rp.goto(`${BASE_URL}/s/${half.id}`);
      checks.leftHalfwayIsNotOnline = await seen(rp.getByText(NO_LONGER), 3_000);
    }
  } finally { await reader.close(); }
  if (checks.leftHalfwayIsNotOnline) online.delete(half.id);
  await page.goto(`${BASE_URL}/book/${BOOK}/share`);
  await shareBtn.waitFor({ timeout: 25_000 });
  for (const box of await page.getByRole('checkbox').all()) await box.check();

  step = 'share';
  await shareBtn.click();
  checks.uploadShown = await seen(page.getByRole('group', { name: 'Uploading the book for your family.' }), 5_000);
  const copyBtn = page.getByRole('button', { name: 'Copy link' });
  const refusal = page.locator('.share-sheet [role="alert"]');
  await copyBtn.or(refusal).first().waitFor({ timeout: 150_000 });
  info.refusal = (await refusal.count()) ? await refusal.first().textContent() : undefined; // our own plain words
  await copyBtn.waitFor({ timeout: 1_000 });
  const href = await page.locator('.share-sheet a').first().getAttribute('href');
  const m = href && new URL(href, BASE_URL).pathname.match(SHARE_PATH);
  checks.linkShape = !!m;
  if (!m) throw new Error('no link');
  sharedPath = `/s/${m[1]}`;
  checks.revokeButtonShown = await seen(page.getByRole('button', { name: 'Stop sharing' }), 2_000);

  step = 'family-view';
  const family = await browser.newContext({ viewport: { width: 375, height: 812 } });
  try {
    const fp = await family.newPage();
    await fp.goto(`${BASE_URL}${sharedPath}`);
    checks.familyClosedFirst = await seen(fp.getByRole('link', { name: 'Open the book' }), 15_000);
    await openBook(fp);
    await fp.locator('#page-1 [data-ready]').waitFor({ timeout: 15_000 });
    checks.familyTeacherLine = await seen(fp.getByText('A teacher checked the English.', { exact: true }), 5_000);
    checks.familyTitle = await seen(fp.getByRole('heading', { name: TITLE }), 2_000);
    let all = true;
    for (const s of FIXTURE) all = (await fp.getByText(s, { exact: true }).count()) >= 1 && all;
    checks.familyAllSentences = all;
    const videoSrc = await fp.locator('video').first().getAttribute('src');
    checks.familyVideoHasSrc = !!videoSrc;
    checks.familyNoHorizontalScroll = await fp.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
    checks.familyDisclaimer = await seen(fp.getByText('Draft English by AI, not an interpreter. It makes mistakes. ASL only.').first(), 2_000);
    if (videoSrc) {
      const r = await fetch(videoSrc, { method: 'HEAD' }).catch(() => null);
      checks.videoReachableBeforeRevoke = r?.status === 200;
      info.videoStatusBeforeRevoke = r?.status ?? 'error';
      // When the video fails, the page asks its host for one byte. That only works if the host allows it.
      info.oneByteStatus = await fp.evaluate((src) => fetch(src, { headers: { Range: 'bytes=0-0' }, cache: 'no-store' }).then((r) => r.status, () => 'refused'), videoSrc);
      checks.pageMayAskForOneByte = info.oneByteStatus === 206;
    }

    step = 'family-file';
    if (videoSrc) {
      const file = readMp4(Buffer.from(await (await fetch(videoSrc)).arrayBuffer()));
      const sent = 8 * 30;
      info.file = { boxes: file.names.slice(0, 4).join(' '), seconds: file.seconds, pictures: file.pictures };
      checks.fileIsAnOrdinaryMp4 = file.names[0] === 'ftyp' && file.names[1] === 'moov' && !file.names.includes('moof') && Math.abs(file.seconds - 8) < 0.1 && file.pictures === sent;
    }
    checks.page3PlaysInChromium = await page3Plays(browser, `${BASE_URL}${sharedPath}`);
    const safari = await webkit.launch({ executablePath: process.env.WEBKIT_PATH }).catch(() => null);
    info.webkit = safari?.version() ?? 'not installed';
    if (safari) {
      try { checks.page3PlaysInWebKit = await page3Plays(safari, `${BASE_URL}${sharedPath}`); } finally { await safari.close(); }
    }

    step = 'family-stage';
    checks.familyNothingOnThePicture = await fp.locator('video').evaluate((v) => !v.controls && v.muted);
    checks.familyButtonNamesDiffer = (await sharedNames(fp)) === 0;
    info.familyLeastPictureInView = await leastPicture(fp, FIXTURE.length); // it only resizes, so it is still one view
    checks.familyPictureInView = info.familyLeastPictureInView >= 0.9;
    // Page 2 starts at 2000 ms and is short, so it plays for the shortest time of a clip, 1200 ms.
    await turnTo(fp, 2);
    await fp.getByRole('button', { name: 'Play page 2 here', exact: true }).click();
    await fp.getByRole('button', { name: 'Pause page 2', exact: true }).waitFor();
    await fp.getByRole('button', { name: 'Play page 2 here', exact: true }).waitFor({ timeout: 10_000 });
    info.familyStopsAfterItsEndMs = Math.round((await fp.locator('video').evaluate((v) => (v.paused ? v.currentTime * 1000 : NaN))) - 3200);
    checks.familyStopsAtItsEnd = info.familyStopsAfterItsEndMs >= 0 && info.familyStopsAfterItsEndMs <= 80;
    checks.familyStageFitsLaptops = await buttonsFitLaptops(fp);

    step = 'family-line-down';
    const theVideo = (url) => url.href === videoSrc;
    await fp.route(theVideo, (route) => route.abort('connectionfailed'));
    await fp.reload();
    checks.familySaysTheVideoDidNotCome = await seen(fp.getByText('We could not load the video.', { exact: true }), 15_000)
      && (await fp.getByText(FIXTURE[1], { exact: true }).count()) >= 1; // the words stay
    await fp.unroute(theVideo);
    await fp.getByRole('button', { name: 'Try again', exact: true }).click();
    checks.familyTryAgainPlays = await fp.waitForFunction(() => document.querySelector('video').currentTime > 2.1, null, { timeout: 20_000 }).then(() => true, () => false)
      && await seen(fp.getByRole('button', { name: /^(Pause page 2|Play page 2 here)$/ }), 2_000);

    step = 'family-date';
    const { expiresAt } = await readShareField(page);
    let ownDates = true;
    let hydrationErrors = 0;
    for (const timezoneId of FAR_ZONES) {
      const reader = await browser.newContext({ viewport: { width: 375, height: 812 }, timezoneId });
      try {
        const rp = await reader.newPage();
        const count = (text) => { if (/hydrat|React error #4\d\d/i.test(text)) hydrationErrors++; };
        rp.on('console', (msg) => { if (msg.type() === 'error') count(msg.text()); });
        rp.on('pageerror', (e) => count(String(e)));
        await rp.goto(`${BASE_URL}${sharedPath}`);
        const date = new Date(expiresAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: timezoneId });
        ownDates = (await seen(rp.getByText(`You can open this book until ${date}.`, { exact: true }), 5_000)) && ownDates;
      } finally { await reader.close(); }
    }
    checks.familyDateInReadersZone = ownDates;
    checks.familyNoHydrationError = hydrationErrors === 0;

    step = 'edit-after-share';
    await page.goto(`${BASE_URL}/book/${BOOK}/review`);
    await page.getByRole('heading', { name: 'Teacher review' }).waitFor({ timeout: 15_000 });
    await page.locator('li[data-page]').nth(1).getByRole('button', { name: /Change$/ }).click();
    await page.getByLabel('English for page 2').fill(EDITED);
    await waitStored(page, 'pages', 'mocked-sp1', 'approvedText', EDITED);
    await waitStored(page, 'books', BOOK, 'status', 'draft');
    await page.goto(`${BASE_URL}/book/${BOOK}/share`);
    checks.editedSinceSharingShown = await seen(page.getByText('The book has changed since you shared it.', { exact: false }));
    await fp.reload();
    await fp.getByText('A teacher checked the English.', { exact: true }).waitFor({ timeout: 15_000 });
    checks.familyStillOldSentence = (await fp.getByText(FIXTURE[1], { exact: true }).count()) >= 1
      && (await fp.getByText(EDITED, { exact: true }).count()) === 0;

    step = 'revoke';
    await page.getByRole('button', { name: 'Stop sharing' }).click();
    await page.waitForTimeout(400); // presses right after the question count for nothing
    const deleted = page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes('/api/share/'), { timeout: 60_000 });
    await page.getByRole('button', { name: 'Yes, stop sharing' }).click();
    const delRes = await deleted;
    info.revokeDeleteStatus = delRes.status();
    checks.revokeDeleteOk = delRes.status() === 200;
    await page.getByText('The link stops working now.', { exact: false }).waitFor({ timeout: 30_000 });
    await page.getByText('1 page is not approved yet.').waitFor({ timeout: 30_000 }); // the edit made the book a draft
    checks.revoked = true;
    const revokedAt = Date.now();
    if (videoSrc) {
      const r0 = await fetch(videoSrc, { method: 'HEAD' }).catch(() => null);
      info.videoStatusRightAfterRevoke = r0?.status ?? 'error';
    }
    await fp.reload();
    checks.familyNeutralAfterRevoke = await seen(fp.getByText(NO_LONGER), 10_000);
    const gone = await fp.locator('body').innerText();
    checks.familyNoTitleLeak = !gone.includes(TITLE);
    checks.familyNoSentenceLeak = ![...FIXTURE, EDITED].some((s) => gone.includes(s));
    online.delete(sharedPath.slice(3)); // stopped: nothing left to clean up
    cleanup = 'revoked';

    step = 'cdn-after-70s';
    if (videoSrc) {
      const wait = Math.max(0, 70_000 - (Date.now() - revokedAt));
      await new Promise((r) => setTimeout(r, wait));
      const r1 = await fetch(videoSrc, { method: 'HEAD' }).catch(() => null);
      info.videoStatusAfter70s = r1?.status ?? 'error';
    }
  } finally {
    await family.close();
  }

  step = 'bad-link';
  const bad = await browser.newContext({ viewport: { width: 375, height: 812 } });
  try {
    const bp = await bad.newPage();
    await bp.goto(`${BASE_URL}/s/not-a-real-id`);
    checks.badLinkNeutral = await seen(bp.getByText(NO_LONGER), 15_000);
  } finally { await bad.close(); }

  step = 'cron';
  const noAuth = await fetch(`${BASE_URL}/api/cron/sweep`);
  info.cronNoAuthStatus = noAuth.status;
  checks.cronRefusesNoAuth = noAuth.status === 401;
  const authed = await fetch(`${BASE_URL}/api/cron/sweep`, { headers: { authorization: `Bearer ${process.env.CRON_SECRET ?? ''}` } });
  info.cronAuthStatus = authed.status;
  const body = await authed.json().catch(() => null);
  info.cronDeletedType = typeof body?.deleted;
  checks.cronAcceptsSecret = authed.status === 200 && typeof body?.deleted === 'number';

  console.log(JSON.stringify({ scenario: 'REAL share (real Blob; MOCKED fixture content, no Sign-Speak cost)', checks, info }, null, 2));
} catch (e) {
  console.log(JSON.stringify({ scenario: 'REAL share', failedStep: step, checks, info: { ...info, uploads }, error: e instanceof Error ? e.name : 'unknown' }, null, 2));
  checks.completed = false;
} finally {
  // Whatever this run left online ends here.
  for (const [id, revokeToken] of online) {
    // Node sends no Origin by itself, and the route refuses a request without the app's own.
    const r = await fetch(`${BASE_URL}/api/share/${id}`, {
      method: 'DELETE',
      headers: { 'content-type': 'application/json', origin: new URL(BASE_URL).origin },
      body: JSON.stringify({ revokeToken }),
    }).catch(() => null);
    if (!r || (!r.ok && r.status !== 404)) cleanup = 'failed';
    else if (cleanup !== 'failed') cleanup = r.ok ? 'revoked' : 'gone';
  }
  console.log(`cleanup: ${cleanup}`);
  await browser.close();
}
process.exit(Object.values(checks).every((v) => v === true) && cleanup !== 'failed' ? 0 : 1);
