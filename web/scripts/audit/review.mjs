const six = (...changes) => Array.from({ length: 6 }, (_, i) => changes[i] ?? {});
const FROG = 'A little frog jumped on my shoes.';
const yes = (english) => ({ authorCheck: 'yes', authorSaw: english });
const maya = { authorNickname: 'Maya' };
const GARDEN = 'On Saturday, I visited my grandmother.';
const HOUSE = 'She had a big garden behind her house.';
const notQuite = { authorCheck: 'no', authorSaw: HOUSE, authorWords: 'My grandmother has a big garden. It is behind her house.' };
const TWO = { irisAgain: 'On Sunday, I visited my grandfather.' };
const path = '/book/mocked-book/review';
const button = (page, name) => page.getByRole('button', { name, exact: true });
/** A double press counts for nothing, so a script has to wait as long as a person does. */
const press = async (page, name) => { await page.waitForTimeout(350); await button(page, name).click(); };
const box = (page, n) => page.getByLabel(`English for page ${n}`);
const more = (name) => async (page) => { await press(page, 'More'); if (name) await press(page, name); };

/** `fill` is no press, so the browser does not know that a person made the room for the question. */
const BAND = { 'layout-jumps': 'The question for the student unfolds under the sentence that was changed.' };

const mixed = six({ ...yes(GARDEN), approved: true }, notQuite, yes('We found tomatoes together.'), { authorCheck: 'unsure', authorSaw: FROG }, {}, yes('Then we made soup for dinner.'));

const states = [
  { name: 'six pages', path, seed: { book: maya } },
  { name: 'answers of every kind', path, seed: { book: maya, pages: mixed } },
  { name: 'the student says no', path, seed: { book: maya, pages: mixed }, act: (page) => press(page, 'Approve and next') },
  { name: 'more', path, seed: { book: maya }, act: more() },
  { name: 'merge asks', path, seed: { book: maya }, act: more('Merge with next') },
  { name: 'delete asks', path, seed: { book: maya }, act: more('Delete page') },
  { name: 'delete asks the student', path, seed: { book: maya, pages: six(yes(GARDEN)) }, act: more('Delete page') },
  { name: 'needs no English', path, seed: { book: maya }, act: more('This page needs no English') },
  {
    name: 'changed, asks the student', path, seed: { book: maya, pages: six(yes(GARDEN)) },
    act: async (page) => { await box(page, 1).fill('On Saturday, I went to see my grandmother.'); await page.keyboard.press('Tab'); },
    allow: BAND,
  },
  {
    name: 'changed, a student without a name', path, seed: { pages: six(yes(GARDEN)) },
    act: async (page) => { await box(page, 1).fill('On Saturday, I went to see my grandmother.'); await page.keyboard.press('Tab'); },
    allow: BAND,
  },
  { name: 'no English on the page', path, seed: { book: maya }, act: async (page) => { await box(page, 1).fill(''); await press(page, 'Approve and next'); } },
  { name: 'IRIS was still working', path, seed: { book: maya, pages: six({ unconfirmed: true }) } },
  { name: 'two readings', path, seed: { book: maya, pages: six(TWO, TWO) } },
  { name: 'two readings, a student without a name', path, seed: { pages: six(TWO) } },
  {
    name: 'two readings, the student is not here', path, seed: { book: maya, pages: six(TWO) }, act: (page) => press(page, 'Maya is not here'),
    allow: { 'axe:target-size': 'On a phone the sentence moves up to the picture. The button above it is half behind the picture until somebody scrolls back.' },
  },
  { name: 'three approved', path, seed: { book: maya, pages: six(...Array(3).fill({ approved: true })) } },
  { name: 'the last page', path, seed: { book: maya, pages: six(...Array(5).fill({ approved: true })) } },
  { name: 'every page approved', path, seed: { book: { ...maya, status: 'approved' }, pages: six(...Array(6).fill({ approved: true })) } },
  { name: 'one page', path, seed: { pages: [{ irisText: 'Hello.' }] } },
  { name: 'no pages', path, seed: { pages: [] } },
  {
    name: 'long sentences', path, seed: { book: maya, pages: Array.from({ length: 3 }, () => ({ irisText: `${'We walked along the river and looked behind every tree, and nobody had seen my dog. '.repeat(3)}`.trim() })) },
    allow: { 'text-cut-off': 'A folded page is one line on a wide window. A press opens it, and there is all of it.' },
  },
  { name: 'the sample book', path, seed: { book: { sample: true, title: 'Sample story' } } },
];
export default states;
