// The first screen. The sample book needs no camera, no key and no saved book.
const DAY = 86_400_000;
const button = (page, name) => page.getByRole('button', { name, exact: true });
const next = (times, then) => async (page) => {
  for (let i = 0; i < times; i++) await button(page, 'Next').click();
  await then?.(page);
};
const write = async (page) => {
  await button(page, 'Write it in my book').click();
  await button(page, 'Back to pencil').waitFor();
};
const LONG = 'On Saturday my dog Rocky ran out of the yard, and I ran after him down the whole street in my socks.';
const ink = { inkText: 'We had a good day.' };
const approved = { approved: true, authorCheck: 'yes' };
const shared = { id: 'mocked', url: 'http://localhost/s/mocked', expiresAt: Date.now() + 5 * DAY, revokeToken: 'mocked' };
const shelf = (page) => page.locator('#books').evaluate((el) => el.scrollIntoView());

const states = [
  { name: 'nothing yet', path: '/' },
  { name: 'in ink', path: '/', act: write },
  { name: 'in ink, changed again', path: '/', act: async (page) => { await write(page); await page.getByRole('textbox').fill('Rocky ran off.'); } },
  { name: 'empty field', path: '/', act: async (page) => { await page.getByRole('textbox').fill(''); await button(page, 'Write it in my book').click(); } },
  { name: 'long sentence', path: '/', allow: { 'layout-jumps': 'the field grows with the words, which come from a script here' }, act: async (page) => { await page.getByRole('textbox').fill(LONG); await write(page); } },
  { name: 'page 2', path: '/', act: next(1) },
  { name: 'page 3, picked', path: '/', act: next(2, (page) => page.locator('fieldset button').first().click()) },
  { name: 'page 4, open', path: '/', act: next(3, (page) => button(page, 'Show the checked English').click()) },
  { name: 'how it was made', path: '/', act: next(4) },
  { name: 'empty shelf', path: '/', act: shelf },
  { name: 'one book', path: '/', seed: [{ book: { id: 'one' } }], act: shelf },
  {
    name: 'many books', path: '/', act: shelf,
    seed: [
      ...Array.from({ length: 8 }, (_, i) => ({ book: { id: `m${i}`, title: `MOCKED: Story ${i + 1}`, createdAt: i }, pages: i + 1, seconds: 3 })),
      { book: { id: 'no-pages', title: 'MOCKED: No sentences', createdAt: 20 }, pages: 0, seconds: 3 },
      { book: { id: 'shared', title: 'MOCKED: Snow', createdAt: 21, authorNickname: 'Leo', status: 'approved', share: shared }, pages: [{ ...approved, ...ink }, { ...approved, ...ink }], seconds: 3 },
      { book: { id: 'long', title: 'MOCKED: The long, long story of my grandmother, her garden and a frog in it', createdAt: 22, authorNickname: 'Bartholomew-Alexander' }, seconds: 3 },
      { book: { id: 'some', title: 'MOCKED: The Lake', createdAt: 23, authorNickname: 'Maya' }, pages: [ink, ink, {}, {}], seconds: 3 },
    ],
  },
  { name: 'delete, asked', path: '/', seed: [{ book: { id: 'one' } }], act: async (page) => { await button(page, 'Delete everything on this device').click(); await button(page, 'Keep my books').waitFor(); } },
  {
    name: 'delete, a link stays', path: '/', seed: [{ book: { id: 'shared', title: 'MOCKED: Snow', status: 'approved', share: shared }, pages: [approved] }],
    act: async (page) => {
      await page.route('**/api/share/**', (route) => route.abort());
      await button(page, 'Delete everything on this device').click();
      await page.waitForTimeout(400);
      await button(page, 'Yes, delete everything').click();
      await page.locator('#books [role="alert"]').waitFor();
    },
  },
  { name: 'how it works', path: '/', act: (page) => page.locator('#how-title').evaluate((el) => el.scrollIntoView()) },
];
export default states;
