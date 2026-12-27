const path = '/book/mocked-book/check';
const said = (authorCheck, authorSaw) => ({ irisText: authorSaw, approvedText: authorSaw, authorCheck, authorSaw });
const press = (name) => async (page) => { await page.getByRole('button', { name, exact: true }).filter({ visible: true }).first().click(); };
const YES = said('yes', 'On Saturday, I visited my grandmother.');
const PICK = { irisAgain: 'She had a small garden behind his house.' };

const states = [
  { name: 'one page', path, seed: { pages: [{ irisText: 'Hello.' }] } },
  { name: 'one page, answered', path, seed: { pages: [said('yes', 'Hello.')] } },
  { name: 'five pages', path, seed: { pages: 5 } },
  { name: 'reading a second time', path, seed: { pages: [YES, {}, {}], book: { wantsSecond: true } },
    act: async (page) => { await page.getByText('a second time').filter({ visible: true }).first().waitFor({ timeout: 3_000 }).catch(() => {}); } },
  { name: 'not quite', path, seed: { pages: [YES, {}, {}] }, act: press('Not quite') },
  { name: 'two readings', path, seed: { pages: [{ ...YES, irisAgain: 'On Sunday, I visited my grandmother.' }, PICK, {}], book: { secondReading: [{ id: 'x', startMs: 60_000, endMs: 61_000, text: 'MOCKED', status: 'final' }] } } },
  { name: 'neither', path, seed: { pages: [PICK, {}] }, act: press('Neither') },
  { name: 'the English has changed', path, seed: { pages: [{ ...YES, approvedText: 'On Saturday I went to see my grandmother.' }, {}] } },
  { name: 'all answered', path, seed: { pages: [YES, { ...said('yes', 'She had a big garden behind her house.'), ...PICK, pick: 'first' }, { ...said('no', 'We found tomatoes together.'), aslOnly: true }, said('unsure', 'A little frog jumped on my shoes.'), said('no', 'My grandmother laughed and laughed.')], book: { authorNickname: 'Maya' } } },
  { name: 'story plays', path, seed: { pages: 4 }, act: press('Play my story') },
  { name: 'add a page', path, seed: { pages: 2 }, act: press('Something missing? Add a page') },
  { name: 'page without words', path, seed: { pages: [YES, { irisText: '', byHand: true }] } },
  { name: 'nothing found', path, seed: { pages: [] } },
  { name: 'live did not finish', path, seed: { pages: 2, book: { live: 'partial' } } },
  { name: 'sample', path, seed: { pages: 2, book: { sample: true } } },
  { name: 'long sentence', path, seed: { pages: [{ irisText: 'On Saturday morning I went to visit my grandmother, and we walked through the big garden behind her house, where we found tomatoes, beans and a small green frog that jumped on my shoes.' }, {}] } },
];
export default states;
