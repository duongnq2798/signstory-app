// Every shared part in every state, on each desk. /dev/look is not in a production build, so this one needs a dev server:
//   npx next dev -p 3360      and then      BASE_URL=http://localhost:3360 npm run audit -- look
const BASE_URL = (process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');

const allow = {
  'two-main-buttons': 'the page shows the filled button in all its states',
  'axe:landmark-unique': 'the page shows the steps of a book more than once',
};
const states = ['student', 'teacher', 'family'].map((desk) => ({ name: desk, path: `/dev/look?desk=${desk}`, allow }));

const missing = (await fetch(`${BASE_URL}/dev/look`).catch(() => null))?.status === 404;
if (missing) console.log('look: /dev/look is only on a dev server');
export default missing && !process.argv.includes('look') ? [] : states;
