// REAL and paid: signs one clip into /sign through live IRIS 5, the way a person at the camera would, and says what the book holds.
// The camera shows the first picture of the clip until "Sign now", and then plays it once.
//
//   BASE_URL=... node scripts/real-story.mjs <clip.mp4> [<result.json>]
//   BASE_URL=... node scripts/real-story.mjs sample [<result.json>]     the sample signer on /sample, as a visitor plays it
//
// SENTENCES='[[300,2133],[4267,7567]]' are the times of the sentences in the clip: then every page is compared with them.
// KEEP=<file> saves the recorded video as well. SECOND=1 waits until the second reading is in the book and saves it too.
// HOST_RULES='MAP vercel.com <address>' is for a network where the upload for the second reading crawls.
// About 1 credit for a clip of 20 seconds, and half a credit more for the second reading.
// Only for clips of our own: it prints the English, so never use it with a person's story.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { MODELS } from '../src/lib/config.ts';
import { acceptSampleTerms, acceptTerms } from './lib/consent.mjs';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';
const [clip, result] = process.argv.slice(2);
if (!clip) throw new Error('Which clip? node scripts/real-story.mjs <clip.mp4>, or: sample');
const sample = clip === 'sample';
const sentences = JSON.parse(process.env.SENTENCES ?? '[]');

/** Runs in the page before the app does: a camera that shows a clip. */
function clipCamera({ data, type }) {
  const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true });
  video.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type }));
  const loaded = new Promise((res, rej) => { video.onloadeddata = res; video.onerror = () => rej(new Error('clip')); });
  const at = {};
  window.clipCamera = {
    at,
    play: async () => {
      const ended = new Promise((res) => { video.onended = res; });
      await video.play();
      at.play = performance.now() - video.currentTime * 1000;
      await ended;
      at.ended = performance.now();
    },
  };
  navigator.mediaDevices.getUserMedia = async () => {
    await loaded;
    const canvas = Object.assign(document.createElement('canvas'), { width: 640, height: 480 });
    const ctx = canvas.getContext('2d');
    const scale = Math.max(640 / video.videoWidth, 480 / video.videoHeight);
    const [w, h] = [video.videoWidth * scale, video.videoHeight * scale];
    let n = 0;
    const draw = () => {
      ctx.drawImage(video, (640 - w) / 2, (480 - h) / 2, w, h);
      ctx.fillStyle = n++ % 2 ? '#000' : '#333'; // a camera never sends the same picture twice
      ctx.fillRect(0, 0, 4, 4);
    };
    draw();
    setInterval(draw, 1000 / 30);
    return canvas.captureStream(); // with a rate, a busy computer recorded no picture for up to 17 seconds, and the second reading lost its place
  };
  window.MediaRecorder = class extends window.MediaRecorder {
    start(...args) { at.recording ??= performance.now(); super.start(...args); }
  };
}

/** The same for /sample, where the app plays its own clip: only notes when it begins and ends. */
function watchSample() {
  const at = {};
  window.clipCamera = { at };
  const { play } = HTMLMediaElement.prototype;
  HTMLMediaElement.prototype.play = function (...args) {
    const playing = play.apply(this, args);
    if (!this.isConnected) {
      this.addEventListener('ended', () => { at.ended ??= performance.now(); }, { once: true });
      playing.then(() => { at.play ??= performance.now() - this.currentTime * 1000; }, () => {});
    }
    return playing;
  };
  window.MediaRecorder = class extends window.MediaRecorder {
    start(...args) { at.recording ??= performance.now(); super.start(...args); }
  };
}

/** The newest book as it is stored on this device, with its video when it is wanted. */
async function storedStory(page, withVideo) {
  return page.evaluate(async ({ id, withVideo }) => {
    const db = await new Promise((res, rej) => { const q = indexedDB.open('signstory', 1); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    const read = (request) => new Promise((res, rej) => { request.onsuccess = () => res(request.result); request.onerror = () => rej(request.error); });
    const tx = db.transaction(['books', 'pages', 'videos']);
    const book = await read(tx.objectStore('books').get(id));
    const pages = await read(tx.objectStore('pages').index('byBook').getAll(id));
    const video = await read(tx.objectStore('videos').get(book.videoId));
    db.close();
    let bytes = '';
    if (withVideo) for (const b of new Uint8Array(video.data)) bytes += String.fromCharCode(b);
    return { book, pages: pages.sort((a, b) => a.order - b.order), video: { mime: video.mime, bytes: video.data.byteLength, data: withVideo ? btoa(bytes) : undefined } };
  }, { id: page.url().match(/\/book\/([^/]+)/)[1], withVideo });
}

const browser = await chromium.launch({ channel: 'chrome', headless: true, args: [
  '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
  ...(process.env.HOST_RULES ? [`--host-resolver-rules=${process.env.HOST_RULES}`] : []),
] });
try {
  const context = await browser.newContext({ permissions: ['camera'], viewport: { width: 1366, height: 633 } });
  if (sample) await context.addInitScript(watchSample);
  else await context.addInitScript(clipCamera, { data: readFileSync(clip).toString('base64'), type: 'video/mp4' });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.name));
  const jobs = []; // of the second reading; a job can be opened only with the key that made it
  page.on('response', async (r) => {
    if (r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/translate' && r.ok()) jobs.push((await r.json()).id);
  });
  await page.goto(`${BASE_URL}${sample ? '/sample' : '/sign'}`);
  await (sample ? acceptSampleTerms : acceptTerms)(page);
  await page.getByRole('button', { name: 'Start', exact: true }).click({ timeout: 20_000 });
  const pressed = Date.now();
  await page.getByRole('status').getByText(sample ? 'Watch now' : 'Sign now', { exact: true }).waitFor({ timeout: 100_000 });
  const signNowMs = Date.now() - pressed;
  if (!sample) await page.waitForTimeout(400); // nobody signs in the same moment
  const signing = sample ? page.waitForFunction(() => window.clipCamera.at.ended, null, { timeout: 60_000 }) : page.evaluate(() => window.clipCamera.play());
  const drafts = [];
  const watch = setInterval(() => { page.getByRole('main').innerText().then((t) => { if (t !== drafts.at(-1)?.t) drafts.push({ at: Date.now(), t }); }, () => {}); }, 500);
  await signing;
  await page.waitForTimeout(sample ? 0 : 900);
  const at = await page.evaluate(() => window.clipCamera.at);
  clearInterval(watch);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  if (!sample) await page.getByRole('button', { name: 'Stop and make my book' }).click(); // the sample stops by itself
  const stopped = Date.now();
  await page.waitForURL(/\/book\/[^/]+(\/check)?$/, { timeout: 60_000 });
  const bookMs = Date.now() - stopped;
  const opened = Date.now();
  let { book, pages, video } = await storedStory(page, Boolean(process.env.KEEP));
  if (process.env.KEEP) writeFileSync(process.env.KEEP, Buffer.from(video.data, 'base64'));
  let secondMs;
  while (process.env.SECOND && !secondMs && Date.now() - opened < 240_000) {
    await page.waitForTimeout(1_000);
    ({ book, pages, video } = await storedStory(page, false));
    if (book.secondReading) secondMs = Date.now() - opened;
  }
  const offset = at.play - at.recording; // where the clip begins in the recording
  const out = {
    label: 'REAL', date: new Date().toISOString(), clip: clip.split(/[\\/]/).pop(), live: book.live, models: book.models, timing: book.timing,
    signNowMs, bookMs, secondMs, secondModel: book.secondReading && MODELS.batch, jobs, secondReading: book.secondReading, recording: { mime: video.mime, bytes: video.bytes, durationMs: book.durationMs }, clipStartsAtMs: Math.round(offset), problems,
    pages: pages.map((p, i) => ({
      startMs: p.startMs, endMs: p.endMs, irisText: p.irisText, irisAgain: p.irisAgain, unconfirmed: p.unconfirmed, segmentIds: p.segmentIds,
      ...(sentences[i] && { offBy: [Math.round(p.startMs - offset - sentences[i][0]), Math.round(p.endMs - offset - sentences[i][1])] }),
    })),
  };
  if (result) writeFileSync(result, JSON.stringify(out, null, 2));
  console.log(JSON.stringify({ ...out, pages: undefined, secondReading: undefined }));
  for (const p of out.pages) console.log(`  ${p.startMs}-${p.endMs}  ${p.offBy ? `off by ${p.offBy.join(' / ')} ms` : ''}  ${p.irisText}${p.irisAgain ? `  |  second: ${p.irisAgain}` : ''}`);
  process.exitCode = book.live === 'complete' && (!sentences.length || pages.length === sentences.length) && (!process.env.SECOND || secondMs) ? 0 : 1;
} finally {
  await browser.close();
}
