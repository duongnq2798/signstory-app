// Makes the pictures that a message shows beside a link, from the real closed book on /dev/look/cover. Needs a dev server (npm run dev).
//   BASE_URL=http://localhost:3000 node scripts/share-pictures.mjs family   for every family link: the book without a word on it
//   BASE_URL=http://localhost:3000 node scripts/share-pictures.mjs app      for the app: the sample book with its title and its line
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:3000';
const FILES = { family: '../src/app/s/[id]/opengraph-image.png', app: '../src/app/opengraph-image.png' };
const MOST_KB = 300;
const wanted = process.argv.slice(2);
if (!wanted.length || wanted.some((name) => !(name in FILES))) { console.error(`Say which: ${Object.keys(FILES).join(', ')}`); process.exit(2); }

const browser = await chromium.launch();
for (const name of wanted) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.goto(`${BASE_URL}/dev/look/cover`);
  await page.locator('#family .closed-book').last().evaluate((book, words) => {
    book.querySelectorAll(words ? '.cover-note' : '.cover-title, .cover-foot').forEach((part) => part.remove());
    const desk = Object.assign(document.createElement('div'), { style: 'position:fixed;inset:0;z-index:9;background:var(--peach)' });
    const place = Object.assign(document.createElement('div'), { style: 'position:absolute;left:376px;top:49px;width:483px' });
    desk.dataset.desk = 'family';
    place.append(book);
    desk.append(place);
    document.body.replaceChildren(desk);
  }, name === 'app');
  await page.evaluate(() => document.fonts.ready);
  const file = fileURLToPath(new URL(FILES[name], import.meta.url));
  await page.screenshot({ path: file });
  const kb = Math.round((await stat(file)).size / 1000);
  console.log(`${name}: ${kb} kB`);
  if (kb > MOST_KB) process.exitCode = 1;
  await page.close();
}
await browser.close();
