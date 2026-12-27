// MOCKED: puts a story into a fresh browser, with FIXTURE sentences (not IRIS output) and a synthetic clip that shows nobody.
// It needs no page of the app and no network, so a smoke can start in any state of a book.
import { makeTestClip } from './testClip.mjs';

export const FIXTURE = [
  'On Saturday, I visited my grandmother.', 'She had a big garden behind her house.', 'We found tomatoes together.',
  'A little frog jumped on my shoes.', 'My grandmother laughed and laughed.', 'Then we made soup for dinner.',
  'I helped her wash the dishes.', "Next week, I'll bring my brother.",
];

const clips = new Map();
const clipOf = (seconds) => clips.get(seconds) ?? clips.set(seconds, makeTestClip(seconds)).get(seconds);

/** Runs in the page. The same stores as in src/lib/book/store.ts, in case the app has not opened them yet. */
const openDb = `new Promise((resolve, reject) => {
  const q = indexedDB.open('signstory', 1);
  q.onupgradeneeded = () => {
    q.result.createObjectStore('books', { keyPath: 'id' }).createIndex('byCreatedAt', 'createdAt');
    q.result.createObjectStore('pages', { keyPath: 'id' }).createIndex('byBook', 'bookId');
    q.result.createObjectStore('videos', { keyPath: 'id' });
  };
  q.onsuccess = () => resolve(q.result);
  q.onerror = () => reject(q.error);
})`;

/**
 * Stores one book and leaves the page on an empty address of the same site. Returns the records as they were stored.
 * `book` and `pages` say what differs from a story that was signed a moment ago:
 *   seedBook(page, { baseUrl, pages: 6 })                                   six untouched pages
 *   seedBook(page, { baseUrl, pages: [{ approved: true }, {}] })            two pages, the first one approved
 */
export async function seedBook(page, { baseUrl, book = {}, pages = 6, seconds = 12 }) {
  const home = new URL(baseUrl).origin;
  const id = book.id ?? 'mocked-book';
  const list = Array.isArray(pages) ? pages : Array.from({ length: pages }, () => ({}));
  const each = (seconds * 1000) / Math.max(1, list.length);
  const records = {
    book: {
      id, title: 'MOCKED: My Grandmother’s Garden', source: 'live', status: 'draft', createdAt: Date.now(), videoId: `${id}-video`,
      recordingMime: 'video/webm', durationMs: seconds * 1000, models: { final: 'iris.5.view', interim: 'iris.5.glimpse' }, live: 'complete', ...book,
    },
    pages: list.map((changes, i) => {
      const irisText = changes.irisText ?? FIXTURE[i % FIXTURE.length];
      return {
        id: `${id}-p${i + 1}`, bookId: id, order: i, startMs: Math.round(i * each), endMs: Math.round((i + 1) * each - 200),
        irisText, approvedText: irisText, approved: false, segmentIds: [`seg_mock_${i + 1}`], ...changes,
      };
    }),
  };
  const clip = await clipOf(seconds);
  const seed = `${home}/__seed`;
  await page.route(`${seed}**`, (route) => route.fulfill(route.request().url().endsWith('.webm')
    ? { contentType: 'video/webm', body: clip } : { contentType: 'text/html', body: '<!doctype html><title>MOCKED</title>' }));
  await page.goto(seed);
  await page.evaluate(`(async ({ book, pages }) => {
    const data = await (await fetch('/__seed.webm')).arrayBuffer();
    const db = await ${openDb};
    const tx = db.transaction(['books', 'pages', 'videos'], 'readwrite');
    tx.objectStore('books').put(book);
    for (const p of pages) tx.objectStore('pages').put(p);
    tx.objectStore('videos').put({ id: book.videoId, mime: 'video/webm', data });
    await new Promise((resolve, reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
    db.close();
  })(${JSON.stringify(records)})`);
  await page.unroute(`${seed}**`);
  return records;
}

/** One record as it stands in the browser: stored(page, 'pages', 'mocked-book-p1'). */
export const stored = (page, store, key) => page.evaluate(`(async () => {
  const db = await ${openDb};
  try {
    return await new Promise((resolve, reject) => {
      const r = db.transaction(${JSON.stringify(store)}).objectStore(${JSON.stringify(store)}).get(${JSON.stringify(key)});
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  } finally { db.close(); }
})()`);

/** Saving takes a moment. Waits until the record holds these fields, and returns it; after five seconds it fails and shows what is there. */
export async function waitStored(page, store, key, fields) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  let record;
  for (const end = Date.now() + 5_000; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) {
    record = await stored(page, store, key);
    if (record && Object.entries(fields).every(([name, value]) => same(record[name], value))) return record;
  }
  const seen = record && Object.fromEntries(Object.keys(fields).map((name) => [name, record[name]]));
  throw new Error(`${store}/${key} should hold ${JSON.stringify(fields)}, but holds ${JSON.stringify(seen)}`);
}
