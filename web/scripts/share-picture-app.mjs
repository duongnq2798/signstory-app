// Makes the picture that a link to the app shows: src/app/opengraph-image.png. It needs a dev server, because /dev is not in a production build:
//   npx next dev -p 3350      and then      BASE_URL=http://localhost:3350 node scripts/share-picture-app.mjs
// PLAIN=<file.png> makes the same book without a word instead.
import { fileURLToPath } from 'node:url';
import { statSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE_URL = (process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
const plain = process.env.PLAIN;
const path = plain ?? fileURLToPath(new URL('../src/app/opengraph-image.png', import.meta.url));
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.goto(`${BASE_URL}/dev/share${plain ? '?plain=1' : ''}`, { waitUntil: 'load', timeout: 60_000 });
await page.addStyleTag({ content: 'nextjs-portal { display: none }' });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path });
await browser.close();
const kB = Math.round(statSync(path).size / 1024);
console.log(`${path}: ${kB} kB`);
if (kB > 300) process.exit(1);
