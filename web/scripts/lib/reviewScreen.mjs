// MOCKED: the teacher's screen, /book/[id]/review, driven like a person. Every part starts from a book of its own.
import { FIXTURE, seedBook, stored, waitStored } from './seed.mjs';
import { SIZES, jumpUnderStage, pictureInView, sharedNames, stageFitsLaptops, stopsBehindStage, tabTo, windowTakenAtZoom } from './stageChecks.mjs';

const seen = (locator, timeout = 5_000) => locator.waitFor({ timeout }).then(() => true, () => false);
const said = (authorCheck, n) => ({ authorCheck, authorSaw: FIXTURE[n - 1] });
const maya = { authorNickname: 'Maya' };

/** Runs in the page: when the rows moved for the last time after a press, and when the clip was asked to play. */
function watchFold() {
  const rows = [...document.querySelectorAll('li[data-page]')];
  const layout = () => rows.map((r) => r.getBoundingClientRect().height.toFixed(1)).join();
  window.__fold = { last: 0, play: 0, moved: false };
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { window.__fold.play ||= performance.now(); return play.call(this); };
  let before = layout();
  requestAnimationFrame(function look() {
    const now = layout();
    if (now !== before) { window.__fold.last = performance.now(); window.__fold.moved = true; before = now; }
    requestAnimationFrame(look);
  });
}

/** Fills `checks` and `info`. `at(name)` says which part runs, for the message when one breaks off. */
export async function reviewScreen(browser, BASE_URL, { checks, info, at }) {
  const context = await browser.newContext({ viewport: SIZES[0] });
  const page = await context.newPage();
  page.on('pageerror', (e) => { checks[`noError: ${e.message.slice(0, 80)}`] = false; });
  const button = (name) => page.getByRole('button', { name, exact: true });
  const box = (n) => page.getByLabel(`English for page ${n}`, { exact: true });
  const heading = (n) => page.getByRole('heading', { name: `Page ${n}`, exact: true });
  const focusIs = (locator) => locator.evaluate((el) => el === document.activeElement);
  /** Not the page that has just folded: it is still there, and nobody can see it. */
  const text = (words) => page.getByText(words, { exact: true }).filter({ visible: true });
  /** A person needs a moment too, and a press right after a change counts for nothing. */
  const press = async (name) => { await page.waitForTimeout(350); await button(name).click(); };
  const open = async (id, seed) => {
    await seedBook(page, { baseUrl: BASE_URL, ...seed, book: { id, ...seed.book } });
    await page.goto(`${BASE_URL}/book/${id}/review`);
    await page.getByRole('heading', { name: 'Teacher review' }).waitFor({ timeout: 15_000 });
  };
  const pageOf = (id, n) => stored(page, 'pages', `${id}-p${n}`);
  const filled = () => page.locator('[data-kind="main"]:visible').allInnerTexts();
  const wholeRows = () => page.evaluate(() => [...document.querySelectorAll('li[data-page]')].every((r) => r.getBoundingClientRect().bottom <= innerHeight));

  at('review-approve');
  await open('six', { book: maya });
  await button('Play page 1 here').waitFor();
  checks.sixPagesStandInTheWindow = await wholeRows();
  checks.approveIsTheOneFilledButton = (await filled()).join() === 'Approve and next';
  await box(1).press('Enter');
  checks.enterNeverApproves = await seen(text('Approved 0 of 6 pages.')) && (await box(1).inputValue()) === FIXTURE[0];
  await page.evaluate(watchFold);
  await press('Approve and next');
  checks.focusGoesToTheNextPage = await focusIs(heading(2));
  await button('Playing page 2').waitFor();
  const fold = await page.evaluate(() => window.__fold);
  info.clipStartsAfterTheFoldMs = Math.round(fold.play - fold.last);
  checks.firstTheFoldThenTheClip = fold.moved && fold.play >= fold.last;
  await button('Approve and next').dblclick();
  checks.doublePressApprovesOnce = await seen(text('Approved 2 of 6 pages.')) && await seen(box(3));
  for (let n = 3; n < 6; n++) await press('Approve and next');
  await page.waitForTimeout(350);
  checks.lastPageSaysApprove = await seen(button('Approve')) && await button('Approve and next').count() === 0;
  await press('Approve');
  checks.saysEveryPageIsApproved = await seen(text('Every page is approved.'));
  await page.waitForTimeout(350);
  const next = page.getByRole('link', { name: 'Next: write it in your own words' });
  checks.nextIsFilledAndHasTheFocus = (await filled()).join().startsWith('Next: write') && await focusIs(next);
  await waitStored(page, 'books', 'six', { status: 'approved' });
  await button('Page 3 We found tomatoes together. Approved Change').click();
  checks.changeOpensAPageAgain = await seen(box(3)) && await focusIs(heading(3));
  checks.nextStaysTheOneFilledButton = (await filled()).join().startsWith('Next: write');

  at('review-title');
  await page.getByLabel('Book title').fill('');
  await page.keyboard.press('Tab');
  checks.emptyTitleRefused = await seen(text('Write a title first.'));
  await page.getByLabel('Book title').fill('MOCKED: The garden');
  await waitStored(page, 'books', 'six', { title: 'MOCKED: The garden' });
  await page.reload();
  checks.titleSurvivesAReload = await seen(page.locator('header').getByText('MOCKED: The garden'));

  at('review-ask-again');
  await open('asked', { book: maya, pages: [said('yes', 1), said('yes', 2), said('unsure', 3)] });
  const question = page.getByRole('group', { name: 'Maya, is this what you signed?' });
  checks.saysWhatTheStudentAnswered = await seen(text('Maya: Yes, I signed that'));
  await box(1).fill('On Saturday, I went to my grandmother.');
  checks.doesNotAskWhileTyping = !(await question.isVisible());
  await button('Approve and next').click(); // it leaves the field, so the student is asked in the same place
  checks.asksTheStudentInsteadOfApproving = await seen(question) && (await button('Approve and next').count()) === 0 && await seen(text('Approved 0 of 3 pages.'));
  checks.theQuestionHasTheFocus = await question.evaluate((el) => el.closest('[tabindex="-1"]') === document.activeElement);
  await press('Not quite');
  checks.notQuiteLeadsToTheEnglish = await focusIs(box(1));
  await press('Approve and next');
  checks.noKeepsThePageOut = await seen(page.getByRole('alert').getByText("The student says this is not what they signed. Change the English, or use the student's words.")) && !(await pageOf('asked', 1)).approved;
  await box(1).fill('On Saturday, I went to see my grandmother.');
  await page.keyboard.press('Tab');
  await question.waitFor();
  await press('Yes, I signed that');
  checks.yesLeadsToApprove = await focusIs(button('Approve and next'));
  await press('Approve and next');
  await waitStored(page, 'pages', 'asked-p1', { approved: true, authorCheck: 'yes', authorSaw: 'On Saturday, I went to see my grandmother.' });
  await box(2).fill('Something else.');
  await box(2).fill(FIXTURE[1]);
  await page.keyboard.press('Tab');
  checks.oldWordingBringsTheOldAnswerBack = await seen(text('Maya: Yes, I signed that')) && !(await question.isVisible());
  await box(2).pressSequentially('And ');
  await page.getByRole('button', { name: /^Page 3 / }).click(); // the question must not push the row away from the pointer
  checks.onePressLeavesAPageInTheMiddleOfTyping = await seen(box(3)) && await focusIs(heading(3));
  await page.getByRole('button', { name: /^Page 2 / }).click();
  checks.theQuestionWaitsOnThatPage = await seen(question) && !(await pageOf('asked', 2)).approved;

  at('review-words');
  const words = 'My grandmother has a garden.';
  await open('words', { pages: [{}, { ...said('no', 2), authorWords: words }, { ...said('no', 3), authorWords: 'We picked tomatoes.' }] });
  await button('page 2').click();
  checks.showsTheStudentsWords = await seen(text(`The student wrote: ${words}`));
  await box(2).pressSequentially(' No');
  await button("Use the student's words").click(); // one press is enough, also in the middle of typing
  checks.wordsMakeThePageReady = (await box(2).inputValue()) === words && await focusIs(button('Approve and next'));
  await press('Approve and next');
  await waitStored(page, 'pages', 'words-p2', { approved: true, authorCheck: 'yes', authorUsed: words });
  await box(3).fill('We picked tomatoes.');
  await page.keyboard.press('Tab');
  checks.typedWordsAreTheStudentsToo = await seen(text("In the student's words"));
  await press('Approve and next');
  await waitStored(page, 'pages', 'words-p3', { approved: true, authorUsed: 'We picked tomatoes.' });

  at('review-two-readings');
  const again = ['On Sunday, I visited my grandmother.', 'He had a big garden behind her house.', 'We found potatoes together.', 'A little dog jumped on my shoes.'];
  await open('two', { book: maya, pages: again.map((irisAgain) => ({ irisAgain })) });
  checks.asksWhichOneTheySigned = await seen(page.getByRole('group', { name: 'Maya, which one did you sign?' }))
    && await box(1).count() === 0 && await button('Approve and next').count() === 0;
  checks.aFoldedPageSaysTwoDrafts = await seen(page.getByRole('button', { name: /^Page 3 .*Two AI drafts$/ }));
  await press(again[0]);
  checks.aPickBecomesTheEnglish = (await box(1).inputValue()) === again[0] && await focusIs(button('Approve and next'))
    && await seen(text('Maya: Yes, I signed that')) && await seen(text(`AI draft: ${FIXTURE[0]}`));
  await press('Approve and next');
  await waitStored(page, 'pages', 'two-p1', { approved: true, approvedText: again[0], pick: 'second', authorCheck: 'yes' });
  checks.saysWhyOnlyHeAndSheDiffer = await seen(text('ASL points. English has to say “he” or “she”. Only you know which.'));
  await press('Neither');
  checks.neitherLeadsToTheEnglish = await focusIs(box(2)) && await seen(text(`IRIS 5 also wrote: ${again[1]}`));
  await box(2).fill('My grandmother had a big garden.');
  await page.keyboard.press('Tab');
  await press('Yes, I signed that');
  await press('Approve and next');
  await waitStored(page, 'pages', 'two-p2', { approved: true, authorCheck: 'yes', pick: 'neither' });
  await press('Maya is not here');
  checks.theTeacherCanGoOnAlone = await focusIs(box(3)) && (await box(3).inputValue()) === FIXTURE[2] && await seen(text(`IRIS 5 also wrote: ${again[2]}`));
  await press('Approve and next');
  await press("I'm not sure");
  checks.notSureLeadsToApprove = await focusIs(button('Approve')) && await seen(text("Maya: I'm not sure"));
  await press('Approve');
  await waitStored(page, 'books', 'two', { status: 'approved' });

  at('review-merge-delete');
  await open('cut', { book: maya, pages: [said('yes', 1), said('yes', 2), said('yes', 3), {}, { aslOnly: true }] });
  await press('More');
  await press('Merge with next');
  checks.theSafeAnswerHasTheFocus = await focusIs(button('Keep both'));
  await press('Keep both');
  checks.keepingLeadsBack = await focusIs(button('Merge with next')) && (await page.locator('li[data-page]').count()) === 5;
  await press('Merge with next');
  await press('Yes, merge');
  checks.mergesAndKeepsTheYes = await focusIs(heading(1)) && (await page.locator('li[data-page]').count()) === 4 && await seen(text('Maya: Yes, I signed that'));
  checks.theStageShowsTheMergedPage = await seen(button('Play page 1 here'));
  await press('More');
  await press('Delete page');
  checks.asksTheStudentBeforeItDeletes = await seen(page.getByRole('group', { name: 'Maya answered this page. Ask Maya: take it out?' }));
  await press('Yes, take it out');
  checks.deletesAndGoesOn = (await page.locator('li[data-page]').count()) === 3 && await focusIs(heading(1)) && (await box(1).inputValue()) === FIXTURE[2];
  await press('Approve and next');
  await press('More');
  await press('This page needs no English');
  checks.aPageCanBeToldInAsl = await seen(page.getByRole('paragraph').filter({ hasText: 'This page is told in ASL.' })) && await box(2).count() === 0;
  await press('Approve and next');
  await press('Approve');
  await waitStored(page, 'books', 'cut', { status: 'approved' });
  const wrote = { inkText: 'I love her garden.', myEnglish: 'I love her garden.' };
  await open('ink', { book: maya, pages: [wrote, {}] });
  await press('More');
  await press('Delete page');
  checks.asksBeforeTheStudentsWritingGoes = await seen(page.getByRole('group', { name: 'Maya wrote on this page. Ask Maya: take it out?' }));
  await open('end', { pages: 2 });
  await button('Page 2 She had a big garden behind her house.').click();
  await press('More');
  await press('Delete page');
  await press('Yes, delete');
  checks.deletingTheLastPageLeadsBack = await focusIs(heading(1)) && await seen(text('Approved 0 of 1 page.'));

  at('review-two-pages');
  await open('long', { book: maya, pages: [{ irisText: `${FIXTURE[0]} ${FIXTURE[1]}`, startMs: 0, endMs: 6_000 }, {}] });
  await press('More');
  await press('Make two pages');
  await page.waitForFunction(() => document.querySelector('video').currentTime > 1.5);
  await button('Cut here').click();
  await button('Play the first part').waitFor();
  await press('Save as two pages');
  checks.aLongPageBecomesTwo = await focusIs(heading(1)) && (await page.locator('li[data-page]').count()) === 3
    && (await box(1).inputValue()) === FIXTURE[0] && await seen(text('Approved 0 of 3 pages.'));
  const firstHalf = await waitStored(page, 'pages', 'long-p1', { approvedText: FIXTURE[0] });
  checks.theCutIsWhereItWasPressed = firstHalf.endMs > 1_400 && firstHalf.endMs < 2_600;
  await press('Approve and next');
  checks.theSecondHalfIsNext = await seen(box(2)) && (await box(2).inputValue()) === FIXTURE[1];

  at('review-add-page');
  await open('gap', { book: maya, pages: [{ approved: true, startMs: 0, endMs: 3_000 }, { startMs: 9_000, endMs: 11_800 }] });
  const at8s = () => page.locator('video').evaluate((v) => new Promise((done) => { v.pause(); v.addEventListener('seeked', () => setTimeout(done, 150), { once: true }); v.currentTime = 8; }));
  await button('Something missing? Add a page').click();
  await at8s();
  await page.getByLabel('What did the student sign here?').fill('A cat came.');
  await button('Add this page').click();
  checks.aTeacherAddsAMissingPage = await seen(box(2)) && (await box(2).inputValue()) === 'A cat came.' && await seen(text('Approved 1 of 3 pages.'));
  checks.theAddedPageHasTheFocus = await focusIs(heading(2));
  checks.theAddedPageWaitsForTheStudent = await seen(text('Maya has not answered.').first()); // for a moment the page that folds says it too
  await press('Approve and next');
  await press('Approve');
  await waitStored(page, 'books', 'gap', { status: 'approved' });

  at('review-keyboard');
  await open('one', { pages: [{ irisText: 'Hello.' }] });
  await tabTo(page, 'Play page 1');
  await page.keyboard.press('Enter');
  const keys = [await seen(button('Playing page 1'))];
  await page.waitForTimeout(350);
  keys.push(await tabTo(page, 'Approve'));
  await page.keyboard.press('Enter');
  keys.push(await seen(text('Every page is approved.')));
  await page.waitForTimeout(400);
  await page.keyboard.press('Enter');
  await page.waitForURL('**/book/one/write', { timeout: 10_000 }).then(() => keys.push(true), () => keys.push(false));
  checks.onePageByKeyboardAlone = keys.every(Boolean);

  at('review-empty');
  await open('none', { pages: [] });
  checks.anEmptyBookLeadsOn = await seen(text('There is no English to check yet.')) && (await filled()).join().startsWith('Next: check the English');

  at('review-stage');
  await open('stage', { book: maya, pages: [said('no', 1), {}, said('unsure', 3), {}, {}, {}] });
  await button('More').click();
  checks.reviewStageFitsLaptops = await stageFitsLaptops(page);
  info.reviewButtonsWithTheSameName = await sharedNames(page);
  checks.reviewButtonNamesDiffer = info.reviewButtonsWithTheSameName === 0;
  await page.setViewportSize(SIZES.at(-1));
  info.reviewFocusBehindStage = (await stopsBehindStage(page)).behind;
  checks.reviewFocusNeverBehindStage = info.reviewFocusBehindStage === 0;
  checks.reviewPageStaysUnderTheStage = (await jumpUnderStage(page)) === 0;
  await button('page 3').click();
  await button('Playing page 3').waitFor();
  checks.reviewPictureInViewOnAPhone = (await pictureInView(page)) >= 0.9
    && await heading(3).evaluate((h) => { const b = h.getBoundingClientRect(); return b.top >= document.querySelector('[data-stage]').getBoundingClientRect().bottom && b.bottom <= innerHeight; });
  checks.reviewWordsHaveRoomAtZoom = (await windowTakenAtZoom(page)) === 0;
  await context.close();
}
