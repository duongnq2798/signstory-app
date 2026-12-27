// What the family sees: the sample book on its family page, with and without the visitor's own sentence.
const button = (page, name) => page.getByRole('button', { name, exact: true });
const open = async (page) => {
  await page.getByRole('link', { name: 'Open the book' }).click();
  await button(page, 'Next').waitFor();
};
const states = [
  { name: 'closed', path: '/s/sample' },
  { name: 'open', path: '/s/sample', act: open },
  {
    name: 'my sentence', path: '/s/sample', act: async (page) => {
      await page.evaluate(() => localStorage.setItem('signstory-sample-line', 'Rocky ran out of the yard on Saturday.'));
      await page.reload();
      await open(page);
      await button(page, 'Show the checked English').click();
    },
  },
  { name: 'last page', path: '/s/sample', act: async (page) => { await open(page); for (let i = 0; i < 3; i++) await button(page, 'Next').click(); } },
];
export default states;
