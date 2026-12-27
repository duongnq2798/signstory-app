import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const kept = new Map<string, string>();
const storage = {
  getItem: (key: string) => kept.get(key) ?? null,
  setItem: (key: string, value: string) => { kept.set(key, value); },
  removeItem: (key: string) => { kept.delete(key); },
};
/** Loads the module like a page that was just opened: what it held in memory is gone. */
const openPage = async () => { vi.resetModules(); return import('./visitorLine'); };

beforeEach(() => { kept.clear(); vi.stubGlobal('localStorage', storage); });
afterEach(() => vi.unstubAllGlobals());

it('keeps the sentence over a reload, without extra spaces', async () => {
  (await openPage()).writeLine('  Rocky   was\ngone. ');
  expect((await openPage()).readLine()).toBe('Rocky was gone.');
});
it('takes it out again', async () => {
  const page = await openPage();
  page.writeLine('Rocky was gone.');
  page.writeLine(null);
  expect(page.readLine()).toBeNull();
  expect(kept.size).toBe(0);
});
it('never holds an empty or an endless sentence', async () => {
  const page = await openPage();
  page.writeLine('   ');
  expect(page.readLine()).toBeNull();
  page.writeLine('a'.repeat(500));
  expect(page.readLine()).toHaveLength(page.MAX_LINE_CHARS);
});
it('works in a browser that blocks storage, until the page is closed', async () => {
  const no = () => { throw new Error('blocked'); };
  vi.stubGlobal('localStorage', { getItem: no, setItem: no, removeItem: no });
  const page = await openPage();
  expect(page.readLine()).toBeNull();
  page.writeLine('Rocky was gone.');
  expect(page.readLine()).toBe('Rocky was gone.');
});
it('keeps words that are not in the book yet over a page turn and a reload', async () => {
  const page = await openPage();
  page.writeDraft('Half a sen');
  expect(page.readDraft()).toBe('Half a sen');
  expect((await openPage()).readDraft()).toBe('Half a sen');
  expect((await openPage()).readLine()).toBeNull();
});
it('forgets the sentence and the words in the field', async () => {
  const page = await openPage();
  page.writeLine('Rocky was gone.');
  page.writeDraft('Half');
  page.forgetVisitor();
  expect([page.readLine(), page.readDraft(), kept.size]).toEqual([null, null, 0]);
});
