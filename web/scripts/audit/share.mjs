// The screen that shares a book, before and after. The link is made up, and nothing goes online.
const INK = ['I went to see my grandma on Saturday.', 'Her garden is as big as our school yard!', 'We picked red tomatoes and ate them there.'];
const YES = { approved: true, authorCheck: 'yes' };
const PAGES = [{ ...YES, inkText: INK[0] }, { ...YES, inkText: INK[1] }, YES, { ...YES, inkText: INK[2] }, { ...YES, aslOnly: true }, YES];
const DAY = 86_400_000;
const link = (more) => ({ id: 'mocked'.padEnd(22, '0'), url: 'https://signstory.example/s/mocked_mocked_mocked12', expiresAt: Date.now() + 7 * DAY, revokeToken: 'mocked', ...more });
const press = (name) => (page) => page.getByRole('button', { name, exact: true }).click();
const share = (name, { book, pages = PAGES, hash = '', act } = {}) => ({
  name, path: `/book/mocked-book/share${hash}`, seed: { book: { status: 'approved', authorNickname: 'Maya', ...book }, pages }, act,
});

const states = [
  share('before'),
  share('the open preview', { act: (page) => page.getByRole('link', { name: 'Open the book' }).click() }),
  share('page 3 of the preview', { hash: '#page-3' }),
  share('no tick', { act: press('Share with family') }),
  share('one page', { pages: [{ ...YES, irisText: 'Hello.' }], book: { authorNickname: undefined, title: 'MOCKED: Hello' } }),
  share('twelve pages in ink', { pages: Array.from({ length: 12 }, (_, i) => ({ ...YES, inkText: INK[i % 3] })), hash: '#page-7' }),
  share('refused', { act: async (page) => { for (const box of await page.getByRole('checkbox').all()) await box.check(); await press('Share with family')(page); await page.getByRole('alert').filter({ hasText: 'link' }).waitFor(); } }),
  share('uploading', { act: async (page) => { await page.route('**/api/share', () => {}); for (const box of await page.getByRole('checkbox').all()) await box.check(); await press('Share with family')(page); } }),
  share('shared', { book: { share: link() } }),
  share('copied', { book: { share: link() }, act: async (page) => { await page.context().grantPermissions(['clipboard-write', 'clipboard-read']); await press('Copy link')(page); } }),
  share('the browser does not copy', { book: { share: link() }, act: press('Copy link') }),
  share('changed', { book: { share: link(), status: 'draft' } }),
  share('stop?', { book: { share: link() }, act: press('Stop sharing') }),
  share('stopped', { book: { share: link() }, act: async (page) => {
    await page.route('**/api/share/*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
    await press('Stop sharing')(page);
    await page.waitForTimeout(400);
    await press('Yes, stop sharing')(page);
  } }),
  share('the last link has ended', { book: { share: link({ expiresAt: Date.now() - DAY }) } }),
  share('not approved', { book: { status: 'draft' }, pages: [YES, {}, {}] }),
  share('no pages', { book: { status: 'draft' }, pages: [] }),
];
export default states;
