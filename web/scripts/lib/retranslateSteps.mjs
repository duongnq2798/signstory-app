// MOCKED: "Translate the whole video" and "Did the AI miss a lot?" on /book/[id]/check. The storage and the translation are answered
// inside the browser, so nothing reaches Sign-Speak and nothing costs credit.
import { acceptTerms, termsQuestion } from './consent.mjs';
import { COPY, mockUpload, reply } from './mockUpload.mjs';
import { seedBook, stored } from './seed.mjs';
import { sharedNames } from './stageChecks.mjs';

const seen = (locator, timeout = 10_000) => locator.waitFor({ timeout }).then(() => true, () => false);
/** The second press of a double click does not answer the warning, so a person needs a second here. */
const WARNING_MS = 1_100;

/** Fills `checks`. `at(name)` says which part runs, for the message when one breaks off. */
export async function retranslateSteps(browser, BASE_URL, { checks, at }) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const button = (name) => page.getByRole('button', { name, exact: true });
  /** Not the line of a page that is open: it is still there, and nobody can see it. */
  const text = (words) => page.getByText(words, { exact: true }).filter({ visible: true });
  const retranslate = button('Translate the whole video');
  const focused = () => page.evaluate(() => document.activeElement?.textContent);
  /** Two pages, and a live translation that broke off, unless `book` says something else. */
  const open = async (id, { book, pages = [{ irisText: 'One.' }, { irisText: 'Two.' }] } = {}) => {
    await seedBook(page, { baseUrl: BASE_URL, book: { id, live: 'partial', ...book }, pages, seconds: 3 });
    await page.goto(`${BASE_URL}/book/${id}/check`);
    await page.getByRole('heading', { level: 1, name: 'Check your story' }).waitFor({ timeout: 15_000 });
  };
  /** The book and its first two pages exactly as they are stored. */
  const all = async (id) => JSON.stringify([await stored(page, 'books', id), await stored(page, 'pages', `${id}-p1`), await stored(page, 'pages', `${id}-p2`)]);
  let sent = 0;
  page.on('request', (r) => { if (/^\/api\/(blob\/upload|translate)/.test(new URL(r.url()).pathname)) sent++; });
  await mockUpload(page);

  at('second-read');
  const offer = text('Did the AI miss a lot?');
  await open('complete', { book: { live: 'complete' } });
  checks.secondReadIsClosed = await seen(offer) && !(await retranslate.isVisible());
  await offer.click();
  checks.secondReadSaysHowLong = await seen(text('IRIS 5 can read the whole video again. This can take a few minutes.')) && await retranslate.isVisible();
  await open('approved', { book: { live: 'complete', status: 'approved' }, pages: [{ approved: true }] });
  checks.noSecondReadOnceApproved = await seen(button('Yes, I signed that')) && (await offer.count()) === 0;

  at('retranslate-asks-first');
  await open('partial');
  await retranslate.click();
  checks.asksBeforeTheVideoLeaves = await seen(termsQuestion(page)) && sent === 0;
  const before = await all('partial');
  await button('Not now').click();
  checks.notNowChangesNothing = await seen(retranslate) && !(await termsQuestion(page).isVisible()) && sent === 0 && (await all('partial')) === before;

  at('retranslate-asked-again');
  const deletedCopies = [];
  await page.route('**/api/blob/tmp', (route) => { deletedCopies.push(route.request().postDataJSON().blobUrl); return route.fulfill({ status: 204 }); });
  // The server does not take the consent, for example because the documents have changed since the page was opened.
  const refuse = reply({ error: { code: 'consent_required', message: 'MOCKED' } }, 403);
  await page.route('**/api/translate', refuse);
  await retranslate.click();
  await acceptTerms(page);
  checks.questionComesBackByItself = await seen(text('Please accept the terms first.'), 20_000) && await termsQuestion(page).isVisible();
  await page.unroute('**/api/translate', refuse);

  at('retranslate-empty');
  await page.route('**/api/translate', reply({ id: 'mocked-job' }));
  await page.route('**/api/translate/mocked-job**', reply({ status: 'completed', segments: [] }));
  await acceptTerms(page);
  const kept = text("We didn't catch any sentences in the whole video, so your sentences were kept.");
  checks.emptyRetranslateSaysSo = await seen(kept, 20_000) && (await kept.getAttribute('role')) === 'status';
  checks.retranslateReadyAgain = await retranslate.isEnabled();
  await page.reload();
  checks.sentencesKept = await seen(text('Two.')) && await seen(text('One.'));
  // Two uploads: the first was refused for the terms, the second was translated.
  checks.eachCopyDeletedOnce = deletedCopies.join() === [COPY, COPY].join();

  at('retranslate-by-keyboard');
  const uploading = text('Stay on this page until the English is here.');
  const hang = () => {}; // the storage never answers
  await page.route('**/api/blob/upload', hang);
  await retranslate.focus();
  await page.keyboard.press('Enter');
  checks.focusStaysOnTheButton = await seen(uploading) && (await focused()) === 'Translate the whole video';
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  checks.focusComesBackAfterCancel = await seen(text('Translation was stopped.')) && !(await uploading.isVisible()) && (await focused()) === 'Translate the whole video';
  await page.unroute('**/api/blob/upload', hang);

  at('retranslate-has-writing');
  sent = 0;
  await open('writing', { pages: [{ irisText: 'One.', myEnglish: 'Mine.' }, {}] });
  await retranslate.click();
  checks.writingBlocksRetranslate = await seen(page.getByRole('alert').getByText("This book already has the student's own writing. Add a page instead.", { exact: true }))
    && (await button('Yes, translate').count()) === 0 && sent === 0;

  at('retranslate-answered');
  const warning = text("This replaces the current sentences, the student's answers and any teacher edits.");
  await open('answered', { pages: [{ authorCheck: 'unsure' }, {}] });
  await retranslate.click();
  checks.answersAskFirst = await seen(warning) && sent === 0;

  at('warning-has-its-own-cancel');
  await open('both', { book: { status: 'approved' }, pages: [{ approved: true }, { approved: true }, { approved: true }] });
  const untouched = await all('both');
  await retranslate.click();
  const cancel = button('Cancel, translate the whole video');
  checks.theWarningHasItsOwnCancel = await seen(warning) && (await page.getByRole('button', { name: /^Cancel/ }).count()) === 1
    && (await sharedNames(page)) === 0 && (await focused()) === 'Cancel';
  await cancel.click();
  checks.cancelKeepsTheBook = await seen(retranslate) && !(await warning.isVisible()) && sent === 0 && (await all('both')) === untouched;

  at('retranslate');
  await page.getByRole('button', { name: /^Page 3/ }).click();
  await button('Playing page 3').waitFor();
  await button('Play page 3 here').waitFor({ timeout: 10_000 }); // the clip is over, and the stage still holds the page
  await page.route('**/api/translate/mocked-job**', reply({
    status: 'completed', segments: [{ id: 'mocked-new', text: 'MOCKED: One new sentence.', startMs: 0, endMs: 900, status: 'final' }],
  }));
  await retranslate.click();
  await page.waitForTimeout(WARNING_MS);
  await button('Yes, translate').click();
  checks.newSentences = await seen(text('MOCKED: One new sentence.'), 20_000) && (await page.locator('.strip-page').count()) === 1;
  checks.stageLeavesReplacedPage = await seen(button('Play page 1 here')) && (await button('Play page 3 here').count()) === 0;

  at('asks-before-it-translates-by-itself');
  await seedBook(page, { baseUrl: BASE_URL, book: { id: 'wants', live: 'not_started', wantsBatch: true }, pages: [], seconds: 3 });
  // The book is opened later in another tab: nobody has agreed there yet.
  const later = await context.newPage();
  let leaving = 0;
  later.on('request', (r) => { if (/\/api\/(blob|translate)/.test(r.url())) leaving++; });
  await later.goto(`${BASE_URL}/book/wants/check`);
  checks.asksBeforeItTranslatesByItself = await seen(termsQuestion(later)) && leaving === 0;
  await later.getByRole('button', { name: 'Not now' }).click();
  await later.reload();
  checks.theWishIsKept = await seen(termsQuestion(later)) && leaving === 0;
  await later.close();

  at('translates-by-itself');
  const translations = new Set(); // one file name per translation, also when its upload is tried twice
  let turnDown;
  const turnedDown = new Promise((resolve) => { turnDown = resolve; });
  await page.route('**/api/blob/upload', async (route) => {
    translations.add(route.request().postDataJSON().payload.pathname.replace(/-2(?=\.\w+$)/, ''));
    await turnedDown;
    await reply({ error: { code: 'upload_failed', message: 'MOCKED' } }, 503)(route);
  });
  await page.goto(`${BASE_URL}/book/wants/check`);
  checks.startsByItself = await seen(page.getByRole('status').filter({ hasText: 'Uploading your video.' })) && await cancel.isVisible();
  checks.saysOnlyTheProgress = !/no English yet|found no|did not (start|finish)/.test(await page.locator('main').innerText());
  turnDown();
  checks.saysItFailed = await seen(text('We could not upload this video. Please try again in a few minutes.'));
  checks.buttonIsThereToTryAgain = await retranslate.isEnabled();
  await page.reload();
  await retranslate.waitFor({ timeout: 15_000 });
  await page.waitForTimeout(1_500);
  checks.startsOnlyOnce = translations.size === 1;
  await context.close();
}
