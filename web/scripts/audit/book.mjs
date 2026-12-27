// The reader: the student's own book, and the family page. The family links come from lib/mockBlob.mjs, so the app has to be started for it
// (see the head of that file).
import { BLOB_URL, familyPath, startMockBlob } from '../lib/mockBlob.mjs';

const store = await startMockBlob();
process.once('beforeExit', () => store.stop());

/** The audit blocks what leaves the app, and the clip of a family link does. This lets it through. */
const withClip = (act) => async (page) => {
  await page.route(`${BLOB_URL}/**`, (route) => route.continue());
  await page.reload();
  await page.waitForTimeout(700);
  await act?.(page);
};
const open = (page) => page.getByRole('link', { name: 'Open the book' }).click();
const press = (name) => (page) => page.getByRole('button', { name, exact: true }).click();
/** The server cannot see which page an address asks for. It sends the closed book, and the page is there as soon as the script runs. */
const LATER_PAGE = { 'layout-jumps': 'the server does not see the part of an address behind #' };
/** Now and then, on a busy computer, the closed book is drawn for a moment before the address opens it. */
const FIRST_PAGE = { 'layout-jumps': 'the closed book can be drawn once before the address opens it' };
const family = (name, book, hash = '', act) => ({
  name: `family, ${name}`, path: familyPath(book) + hash, act: withClip(act), allow: { '': undefined, '#page-1': FIRST_PAGE }[hash] ?? (hash ? LATER_PAGE : undefined),
});
const PAGES = [{ approved: true, inkText: 'I went to see my grandma.' }, { approved: true }, { aslOnly: true }, {}];
const own = (name, o = {}) => ({ name: `own, ${name}`, path: `/book/mocked-book${o.hash ?? ''}`, seed: { book: { authorNickname: 'Maya' }, pages: o.pages ?? PAGES }, act: o.act });

const states = [
  family('closed', 'six'),
  family('page 1', 'six', '', open),
  family('checked English', 'six', '#page-1', press('Show the checked English')),
  family('pencil', 'six', '#page-3'),
  family('told in ASL', 'six', '#page-5'),
  family('a long line', 'six', '#page-6'),
  family('how it was made', 'six', '#how'),
  family('all pages', 'six', '#page-2', async (page) => { await page.getByText('All pages', { exact: true }).click(); await page.getByText('All pages', { exact: true }).scrollIntoViewIfNeeded(); }),
  family('one page', 'one', '#page-1'),
  family('twelve pages', 'twelve', '#page-7'),
  family('an old share', 'old', '#page-1'),
  family('a sample', 'sample', '#page-2'),
  family('no video', 'novideo', '#page-1'),
  { name: 'family, no longer shared', path: familyPath('ended') },
  own('page 1'),
  own('pencil', { hash: '#page-2' }),
  own('closed', { act: press('Cover') }),
  own('no sentences', { pages: [] }),
];
export default states;
