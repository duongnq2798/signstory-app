// MOCKED: opens every screen in the states a person can reach, at four window sizes, and looks for what they would trip over.
// Nothing leaves the app: Sign-Speak, uploads and sharing are blocked or answered here.
//   BASE_URL=http://localhost:3000 npm run audit                 every screen
//   BASE_URL=http://localhost:3000 npm run audit -- check write  the screens in scripts/audit/check.mjs and write.mjs
// A screen file exports a list of states: { name, path, seed?, consent?, act?, allow? }
//   seed     what seedBook() gets, or a list of books              consent  false shows the question, true (default) has answered it
//   act      async (page) => …, brings the page into the state     allow    ids of findings that are right here, with the reason
// Pictures, one sheet per size and report.json go to OUT (default .audit/).
import { createRequire } from 'node:module';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { FAKE_CAMERA, mockLiveService } from './lib/mockLive.mjs';
import { seedBook } from './lib/seed.mjs';

const BASE_URL = (process.env.BASE_URL ?? 'http://localhost:3000').replace(/\/+$/, '');
const OUT = resolve(process.env.OUT ?? '.audit');
const SIZES = [[1366, 633], [1440, 789], [810, 1080], [390, 664]];
const AT_ONCE = Number(process.env.AT_ONCE ?? 3);
const CONSENT_VERSION = '2024-04-09';
const axeSource = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

const folder = new URL('./audit/', import.meta.url);
const wanted = process.argv.slice(2);
const files = (await readdir(folder)).filter((f) => f.endsWith('.mjs') && (!wanted.length || wanted.includes(f.slice(0, -4))));
if (!files.length) { console.error(`No screen file for: ${wanted.join(', ')}`); process.exit(2); }
const states = (await Promise.all(files.map(async (f) => {
  const { default: list } = await import(pathToFileURL(join(folder.pathname.replace(/^\/(\w:)/, '$1'), f)).href);
  return list.map((s) => ({ ...s, screen: f.slice(0, -4) }));
}))).flat();

/** Runs in the page before anything else: adds up every jump of the layout that nobody caused by a press. */
function watchJumps() {
  window.__jumps = [];
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) if (!e.hadRecentInput && e.value > 0.001) window.__jumps.push({ value: e.value, what: e.sources?.map((s) => s.node?.nodeName + '.' + (s.node?.className ?? '')).join(' ').slice(0, 120) });
  }).observe({ type: 'layout-shift', buffered: true });
}

/** Runs in the page. Everything that can be measured without a person. */
function measure() {
  const found = [];
  const say = (id, el, text) => found.push({ id, where: el ? `<${el.nodeName.toLowerCase()}> "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 60)}"` : '', text });
  const shown = (el) => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && el.getClientRects().length > 0;
  const hiddenOnPurpose = (el) => { const r = el.getBoundingClientRect(); return r.width <= 1 || r.height <= 1; };
  /** A cover on the shelf cuts a long name after two lines. That is right only while the same words stand in full beside it. */
  const inFullNearby = (el) => [...document.querySelectorAll('h1, h2, h3, p')].some((o) => o !== el && shown(o) && o.textContent.trim() === el.textContent.trim() && o.scrollHeight <= o.clientHeight + 2);

  const wide = document.documentElement.scrollWidth - innerWidth;
  if (wide > 1) {
    const worst = [...document.body.querySelectorAll('*')].filter((el) => shown(el) && el.getBoundingClientRect().right > innerWidth + 1).at(-1);
    say('sideways-scroll', worst, `the page is ${wide} px wider than the window`);
  }
  for (const el of document.querySelectorAll('a[href], button, input, select, textarea, summary, [role="button"], [tabindex="0"]')) {
    if (!shown(el) || hiddenOnPurpose(el) || el.disabled) continue;
    const label = el.closest('label');
    const r = (el.matches('input[type="checkbox"], input[type="radio"]') && label ? label : el).getBoundingClientRect();
    const inText = el.matches('a') && getComputedStyle(el).display === 'inline' && el.parentElement.textContent.trim().length > el.textContent.trim().length + 10;
    if (r.height < 24 && !inText) say('target-tiny', el, `${Math.round(r.width)}x${Math.round(r.height)} px`);
    else if (r.height < 43.5 && !inText) say('target-small', el, `${Math.round(r.width)}x${Math.round(r.height)} px, our own rule is 44`);
  }
  for (const el of document.body.querySelectorAll('*')) {
    const s = getComputedStyle(el);
    const cuts = /hidden|clip/.test(s.overflowX + s.overflowY);
    const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (ownText && shown(el) && !hiddenOnPurpose(el)) {
      if (cuts && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 2) && !(s.webkitLineClamp !== 'none' && inFullNearby(el))) say('text-cut-off', el, `${el.scrollWidth}x${el.scrollHeight} of text in ${el.clientWidth}x${el.clientHeight}`);
      if (parseFloat(s.fontSize) < 12) say('text-tiny', el, s.fontSize);
    }
  }
  const filled = [...document.querySelectorAll('[data-kind="main"]')].filter(shown);
  if (filled.length > 1) say('two-main-buttons', filled[1], `${filled.length} filled buttons on one screen`);
  if (document.querySelectorAll('h1').length !== 1) say('one-h1', null, `${document.querySelectorAll('h1').length} main headings`);
  const jumps = (window.__jumps ?? []).reduce((sum, j) => sum + j.value, 0);
  if (jumps > 0.02) say('layout-jumps', null, `${jumps.toFixed(3)}: ${window.__jumps.map((j) => j.what).join(' | ').slice(0, 200)}`);
  return found;
}

async function audit(browser, state, [width, height]) {
  const context = await browser.newContext({ viewport: { width, height }, permissions: ['camera'], reducedMotion: 'reduce' });
  const findings = [];
  const add = (id, text, where = '') => findings.push({ id, text, where });
  const picture = `${state.screen}-${state.name}@${width}.png`.replace(/[^\w@.-]+/g, '-');
  try {
    await mockLiveService(context, BASE_URL);
    await context.addInitScript(watchJumps);
    if (state.consent !== false) {
      await context.addInitScript((v) => { for (const who of ['self', 'video', 'sample']) sessionStorage.setItem(`signstory-consent-${who}`, v); }, CONSENT_VERSION);
    }
    const page = await context.newPage();
    page.on('pageerror', (e) => add('page-error', e.message.split('\n')[0]));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) add('console-error', m.text().slice(0, 200)); });
    for (const seed of [state.seed ?? []].flat()) await seedBook(page, { baseUrl: BASE_URL, ...seed });
    await page.goto(BASE_URL + state.path, { waitUntil: 'load', timeout: 60_000 });
    await page.locator('h1').first().waitFor({ timeout: 15_000 });
    await page.waitForTimeout(400);
    await state.act?.(page);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(OUT, picture) });
    findings.push(...await page.evaluate(measure));
    await page.evaluate(axeSource);
    const { violations } = await page.evaluate(() => window.axe.run(document, { resultTypes: ['violations'], runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }));
    for (const v of violations) add(`axe:${v.id}`, `${v.impact}: ${v.help} (${v.nodes.length})`, v.nodes[0].html.slice(0, 160));
  } catch (e) {
    add('did-not-get-there', e.message.split('\n')[0]);
  } finally {
    await context.close();
  }
  return { screen: state.screen, state: state.name, size: `${width}x${height}`, picture, findings: findings.filter((f) => !(f.id in (state.allow ?? {}))) };
}

/** All pictures of one size on one sheet. */
async function sheet(browser, results, [width, height]) {
  const mine = results.filter((r) => r.size === `${width}x${height}`);
  const cells = await Promise.all(mine.map(async (r) => {
    const png = await readFile(join(OUT, r.picture)).catch(() => null);
    return `<figure><figcaption>${r.screen}: ${r.state}${r.findings.length ? ` · ${r.findings.length} findings` : ''}</figcaption>${png ? `<img src="data:image/png;base64,${png.toString('base64')}">` : ''}</figure>`;
  }));
  const cols = width > 700 ? 3 : 6;
  const page = await browser.newPage({ viewport: { width: 1800, height: 200 } });
  await page.setContent(`<style>body{margin:16px;display:grid;grid-template-columns:repeat(${cols},1fr);gap:16px;font:600 15px system-ui;background:#ddd}figure{margin:0}figcaption{padding:4px 0}img{width:100%;display:block;border:1px solid #888}</style>${cells.join('')}`);
  await page.screenshot({ path: join(OUT, `sheet-${width}.png`), fullPage: true });
  await page.close();
}

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const browser = await chromium.launch({ args: FAKE_CAMERA });
const jobs = states.flatMap((state) => SIZES.map((size) => ({ state, size })));
const results = [];
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  for (let job = jobs.shift(); job; job = jobs.shift()) results.push(await audit(browser, job.state, job.size));
}));
results.sort((a, b) => (a.screen + a.state + a.size).localeCompare(b.screen + b.state + b.size));
await Promise.all(SIZES.map((size) => sheet(browser, results, size)));
await browser.close();
await writeFile(join(OUT, 'report.json'), JSON.stringify(results, null, 1));

const grouped = new Map();
for (const r of results) for (const f of r.findings) {
  const key = `${r.screen}: ${r.state} · ${f.id} · ${f.text}${f.where ? ` · ${f.where}` : ''}`;
  grouped.set(key, [...(grouped.get(key) ?? []), r.size]);
}
for (const [key, sizes] of grouped) console.log(`${key}  [${sizes.length === SIZES.length ? 'every size' : sizes.join(' ')}]`);
console.log(`${results.length} pictures of ${states.length} states, ${grouped.size} findings. Look at ${OUT}`);
process.exit(grouped.size ? 1 : 0);
