// MOCKED smoke of a book after it was signed: Teacher review, the clip player and the labels in the student's own book, another translation
// of the whole video. The share screen has its own: smoke:share-screen. FIXTURE sentences (not IRIS output) and a synthetic clip in fresh browsers.
// No Sign-Speak API calls, no Blob calls, no credit cost.
// Requires a running server (BASE_URL), and ffmpeg on the PATH. Prints names with true or false, and numbers.
import { chromium } from 'playwright';
import { ownBookSteps } from './lib/ownBookSteps.mjs';
import { retranslateSteps } from './lib/retranslateSteps.mjs';
import { reviewScreen } from './lib/reviewScreen.mjs';

const BASE_URL = (process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
/** For each part. A check that waits inside the page has no end of its own. */
const LIMIT_MS = 110_000;

const checks = {};
const info = {};
const from = Date.now();
let step = 'launch';
let failedStep;
let error;
const browser = await chromium.launch();
let limit;
try {
  for (const part of [reviewScreen, ownBookSteps, retranslateSteps]) {
    clearTimeout(limit);
    limit = setTimeout(() => { console.error(`${step}: more than ${LIMIT_MS / 1000} s, so the browser closes`); void browser.close(); }, LIMIT_MS);
    await part(browser, BASE_URL, { checks, info, at: (name) => { step = name; } });
  }
} catch (e) {
  checks.completed = false;
  failedStep = step;
  error = e instanceof Error ? e.name : 'unknown';
  if (process.env.DEBUG_SMOKE) console.error(e);
} finally {
  clearTimeout(limit);
  await browser.close();
}
info.seconds = Math.round((Date.now() - from) / 1000);
console.log(JSON.stringify({ scenario: 'MOCKED review, own book, translate again', failedStep, error, checks, info }, null, 2));
process.exit(Object.values(checks).every((v) => v === true) ? 0 : 1);
