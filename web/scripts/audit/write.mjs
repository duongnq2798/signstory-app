const YES = { approved: true };
const INK = { ...YES, inkText: 'I went to see my grandma on Saturday.', myEnglish: 'I went to see my grandma on Saturday.' };
const LONG = 'My grandma and I picked red tomatoes and green beans in the garden behind the old house, and then we washed them, cut them, and cooked them all afternoon, because my brother wanted to bring soup to his friends.';
const MINE = 'A small frog jumped on my shoe!';
const pages = [INK, { ...INK, inkText: 'Her garden is so big!' }, { ...YES, aslOnly: true }, YES, YES, {}];
const seed = { pages, book: { authorNickname: 'Maya' } };
const path = '/book/mocked-book/write';

const press = (page, name) => page.getByRole('button', { name, exact: true }).click();
const write = async (page, text = MINE) => { await page.locator('textarea').fill(text); await page.waitForTimeout(900); };

const states = [
  { name: 'covered', act: () => {} },
  { name: 'shown', act: (page) => press(page, 'Show it now') },
  { name: 'written', act: (page) => write(page) },
  { name: 'in ink', act: async (page) => { await write(page); await press(page, 'Write it in my book'); } },
  { name: 'changed after', act: async (page) => { await write(page); await press(page, 'Write it in my book'); await write(page, 'A small green frog jumped on my shoe!'); } },
  { name: 'compare', act: async (page) => { await write(page); await press(page, 'Compare'); } },
  { name: 'long', act: async (page) => { await write(page, LONG); await press(page, 'Write it in my book'); } },
  { name: 'no words', act: (page) => press(page, 'Write it in my book') },
  { name: 'not approved', hash: '#page-6', act: async (page) => { await write(page, 'We ate soup.'); await press(page, 'Compare'); } },
  { name: 'told in ASL', hash: '#page-3' },
  { name: 'one page', seed: { pages: [{ ...YES, irisText: 'Hello.' }] } },
  { name: 'sample book', seed: { pages: 2, book: { sample: true } } },
  { name: 'no pages', seed: { pages: 0 } },
].map(({ hash = '', ...state }) => ({ seed, path: path + hash, ...state }));
export default states;
