// Takes the pictures of the README from the app itself. Needs ffmpeg on the PATH and the built app, started with a made-up key:
//   cd web && npm ci && npm run build && SIGN_SPEAK_API_KEY=s8k_sk_dummy npx next start -p 3470
//   cd web && node ../docs/screenshots/make.mjs      in a second terminal; BASE_URL is another address
// The story is the sample book: words that IRIS 5 returned for Sign-Speak's computer-made avatar. Sentences in ink are ours.
// Nothing leaves the app: every other address, and every route that would upload or translate, is blocked or answered here.
import { readFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const HERE = import.meta.dirname;
const WEB = join(HERE, '../../web');
const load = (path) => import(pathToFileURL(path).href);
const { chromium } = await load(createRequire(join(WEB, 'package.json')).resolve('playwright')).then((m) => m.default ?? m);
const { mockLiveService } = await load(join(WEB, 'scripts/lib/mockLive.mjs'));
const { seedBook } = await load(join(WEB, 'scripts/lib/seed.mjs'));

const BASE_URL = (process.env.BASE_URL ?? 'http://localhost:3470').replace(/\/+$/, '');
const MOST_KB = 400;
const LAPTOP = { width: 1366, height: 768 };
const PHONE = { width: 390, height: 780 };

const run = JSON.parse(readFileSync(join(WEB, 'src/lib/sampleRun.json'), 'utf8'));
const book = { id: 'sample', title: 'The Day Rocky Ran Away', sample: true, recordingMime: 'video/mp4', durationMs: run.video.durationMs };
/** The pages of the sample run, and what a person has done with them since. */
const pages = (...changes) => run.pages.map(({ startMs, endMs, irisText, irisAgain }, i) => ({
  startMs, endMs, irisText, approvedText: irisText, ...(irisAgain && { irisAgain }), ...changes[i],
}));
const yes = (i) => ({ authorCheck: 'yes', authorSaw: run.pages[i].irisText });
const button = (page, name) => page.getByRole('button', { name, exact: true }).filter({ visible: true }).first();

const LAKE = 'We looked for him at Maple Lake.';
const THEA = run.pages[2].irisAgain;
const neither = { pick: 'neither', authorCheck: 'no', authorSaw: run.pages[1].irisText, authorWords: LAKE };
const lake = { ...neither, approvedText: LAKE, authorUsed: LAKE, authorCheck: 'yes', authorSaw: LAKE };
const him = { pick: 'second', approvedText: THEA, authorCheck: 'yes', authorSaw: THEA };
const INK = ['My dog Rocky was gone!', 'We went to Maple Lake to look for him.', 'Thea looked under a bridge. There he was!'];

/** `page` counts from 0: the clip stands in the middle of it, where the hands are up. `height` leaves out what is below. */
const PICTURES = [
  { name: 'first-screen', size: LAPTOP, path: '/' },
  { name: 'check', size: LAPTOP, page: 2, path: '/book/sample/check#page-3', seed: { book, pages: pages(yes(0), neither) } },
  { name: 'review', size: LAPTOP, height: 732, page: 1, path: '/book/sample/review#page-2', seed: { book, pages: pages({ ...yes(0), approved: true }, lake, him, yes(3)) } },
  {
    name: 'write', size: LAPTOP, height: 692, page: 2, path: '/book/sample/write#page-3',
    seed: { book: { ...book, status: 'approved' }, pages: pages(...[yes(0), lake, him, yes(3)].map((p, i) => ({ ...p, approved: true, ...(i < 2 && { inkText: INK[i], myEnglish: INK[i] }) }))) },
    act: async (page) => {
      await page.locator('textarea').fill(INK[2]);
      await page.waitForTimeout(900); // the words are saved, and a press counts again
      await button(page, 'Write it in my book').click();
      await button(page, 'Back to pencil').waitFor();
      await page.waitForTimeout(900);
      await button(page, 'Compare').click();
    },
  },
  {
    name: 'family-phone', size: PHONE, path: '/s/sample',
    act: async (page) => {
      await page.getByRole('link', { name: 'Open the book' }).click();
      for (let i = 0; i < 3; i++) await button(page, 'Next').click();
    },
  },
];

/** The stand-in clip of the seed makes room for the sample video, which is a public file of the app. */
const useSampleVideo = (page) => page.evaluate(async (src) => {
  const data = await (await fetch(src)).arrayBuffer();
  const db = await new Promise((resolve, reject) => { const q = indexedDB.open('signstory', 1); q.onsuccess = () => resolve(q.result); q.onerror = () => reject(q.error); });
  const tx = db.transaction('videos', 'readwrite');
  tx.objectStore('videos').put({ id: 'sample-video', mime: 'video/mp4', data });
  await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
  db.close();
}, run.video.src);

const wanted = process.argv.slice(2);
const browser = await chromium.launch();
for (const { name, size, height = size.height, path, page: at, seed, act } of PICTURES.filter((p) => !wanted.length || wanted.includes(p.name))) {
  const context = await browser.newContext({ viewport: size, reducedMotion: 'reduce', deviceScaleFactor: size === PHONE ? 2 : 1 });
  await mockLiveService(context, BASE_URL);
  const page = await context.newPage();
  if (seed) {
    await seedBook(page, { baseUrl: BASE_URL, seconds: 3, ...seed });
    await useSampleVideo(page);
  }
  await page.goto(BASE_URL + path);
  await page.locator('h1').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await act?.(page);
  await page.waitForTimeout(1_500); // the first picture of the video
  if (at !== undefined) {
    const { startMs, endMs } = run.pages[at];
    await page.locator('video').first().evaluate((video, s) => new Promise((resolve) => { video.addEventListener('seeked', resolve, { once: true }); video.currentTime = s; }), (startMs + endMs) / 2000);
    await page.waitForTimeout(300);
  }
  await page.evaluate(() => document.activeElement?.blur());
  const file = join(HERE, `${name}.png`);
  await page.screenshot({ path: file, clip: { x: 0, y: 0, width: size.width, height } });
  const kb = Math.round((await stat(file)).size / 1000);
  console.log(`${name}.png: ${kb} kB`);
  if (kb > MOST_KB) { console.error(`${name}.png is over ${MOST_KB} kB`); process.exitCode = 1; }
  await context.close();
}
await browser.close();
