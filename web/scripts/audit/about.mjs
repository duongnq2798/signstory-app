// The page about the app: words, one table and links.
const at = (heading) => async (page) => { await page.getByText(heading, { exact: true }).first().evaluate((el) => el.scrollIntoView()); };
const states = [
  { name: 'top', path: '/about' },
  { name: 'table', path: '/about', act: at('How far a story travels') },
  { name: 'end', path: '/about', act: at('How long does a family link work?') },
];
export default states;
