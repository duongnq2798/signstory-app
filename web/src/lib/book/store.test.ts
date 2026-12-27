import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openBookStore, type NewBookInput } from './store';
import type { Book, DraftPage, Page } from './types';
import { keepTyping, unsavedTyping } from './unsaved';

const input: NewBookInput = { title: 'T', source: 'live', recordingMime: 'video/mp4', durationMs: 5000, models: { final: 'iris.5.view', interim: 'iris.5.glimpse' } };
const drafts: DraftPage[] = [
  { startMs: 0, endMs: 1000, irisText: 'One.', segmentIds: ['seg_1'] },
  { startMs: 1000, endMs: 2000, irisText: 'Two.', segmentIds: ['seg_2'], unconfirmed: true },
];
const video = () => new Blob(['video-bytes'], { type: 'video/mp4' });
const newStore = () => openBookStore(`test-${crypto.randomUUID()}`);

describe('book store', () => {
  it('creates a draft book whose pages start from the IRIS text, and keeps the video', async () => {
    const store = await newStore();
    const book = await store.createBook(input, drafts, video());
    expect(book.status).toBe('draft');
    expect(await store.getBook(book.id)).toEqual(book);
    const pages = await store.getPages(book.id);
    expect(pages.map((p) => [p.order, p.irisText, p.approvedText, p.approved, p.segmentIds])).toEqual([
      [0, 'One.', 'One.', false, ['seg_1']],
      [1, 'Two.', 'Two.', false, ['seg_2']],
    ]);
    expect(pages[1].unconfirmed).toBe(true);
    expect(pages[0]).not.toHaveProperty('unconfirmed');
    const v = await store.getVideo(book.videoId);
    expect(v?.type).toBe('video/mp4');
    expect(await v?.text()).toBe('video-bytes');
  });
  it('creates a book with zero pages (nothing recognised) without losing the video', async () => {
    const store = await newStore();
    const book = await store.createBook(input, [], video());
    expect(await store.getPages(book.id)).toEqual([]);
    expect(await store.getVideo(book.videoId)).toBeDefined();
  });
  it('lists books newest first', async () => {
    const store = await newStore();
    const a = await store.createBook({ ...input, createdAt: 1 }, [], video());
    const b = await store.createBook({ ...input, createdAt: 2 }, [], video());
    expect((await store.listBooks()).map((x) => x.id)).toEqual([b.id, a.id]);
  });
  it('replaces the pages of a book', async () => {
    const store = await newStore();
    const book = await store.createBook(input, drafts, video());
    const [first] = await store.getPages(book.id);
    await store.replacePages(book.id, [{ ...first, approvedText: 'Edited.', approved: true }]);
    expect((await store.getPages(book.id)).map((p) => [p.approvedText, p.approved])).toEqual([['Edited.', true]]);
  });
  it('deletes a book with its pages and video', async () => {
    const store = await newStore();
    const book = await store.createBook(input, drafts, video());
    await store.deleteBook(book.id);
    expect(await store.getBook(book.id)).toBeUndefined();
    expect(await store.getPages(book.id)).toEqual([]);
    expect(await store.getVideo(book.videoId)).toBeUndefined();
  });
  it('deletes everything', async () => {
    const store = await newStore();
    await store.createBook(input, drafts, video());
    await store.deleteEverything();
    expect(await store.listBooks()).toEqual([]);
  });

  it('round-trips live outcome and timing, and still loads older books without them', async () => {
    const store = await newStore();
    const withMeta = await store.createBook({ ...input, live: 'partial', timing: { offsetMs: 1234, correctionMs: -200 } }, drafts, video());
    const loaded = await store.getBook(withMeta.id);
    expect(loaded?.live).toBe('partial');
    expect(loaded?.timing).toEqual({ offsetMs: 1234, correctionMs: -200 });
    const old = await store.createBook(input, drafts, video());
    const oldLoaded = await store.getBook(old.id);
    expect(oldLoaded).not.toHaveProperty('live');
    expect(oldLoaded).not.toHaveProperty('timing');
  });
});

describe('a sample book', () => {
  it('keeps its mark when it is saved and reviewed, and no other book gets one', async () => {
    const store = await newStore();
    const sample = await store.createBook({ ...input, sample: true }, drafts, video());
    expect((await store.getBook(sample.id))?.sample).toBe(true);
    await store.update(sample.id, (stored, pages) => ({ book: { ...stored, title: 'Renamed' }, pages }));
    expect(await store.getBook(sample.id)).toMatchObject({ title: 'Renamed', sample: true });
    const own = await store.createBook(input, drafts, video());
    expect(await store.getBook(own.id)).not.toHaveProperty('sample');
    expect((await store.listBooks()).map((b) => [b.id, b.sample === true]).sort()).toEqual([[sample.id, true], [own.id, false]].sort());
  });
});

describe('update', () => {
  it('changes the book as it is stored now, in one go, and removes pages that were merged or deleted', async () => {
    const store = await newStore();
    const book = await store.createBook(input, drafts, video());
    const other = await store.createBook({ ...input, title: 'Other' }, drafts, video());
    const [first, second] = await store.getPages(book.id);
    const edited = { ...first, approvedText: 'One, edited.', approved: true };
    const done = await store.update(book.id, (stored, pages) => {
      expect([stored, pages]).toEqual([book, [first, second]]);
      return { book: { ...stored, title: 'Renamed', status: 'approved' }, pages: [edited] };
    });

    expect(done).toEqual({ book: { ...book, title: 'Renamed', status: 'approved' }, pages: [edited] });
    expect(await store.getBook(book.id)).toEqual(done?.book);
    expect(await store.getPages(book.id)).toEqual([edited]);
    expect(await store.getPages(other.id)).toHaveLength(2);
  });
  it('saves a book with no pages left', async () => {
    const store = await newStore();
    const book = await store.createBook(input, drafts, video());
    await store.update(book.id, (stored) => ({ book: stored, pages: [] }));
    expect(await store.getPages(book.id)).toEqual([]);
    expect(await store.getBook(book.id)).toEqual(book);
  });
  it('loses nothing when two tabs change the same book at the same time', async () => {
    const name = `test-${crypto.randomUUID()}`;
    const tabs = [await openBookStore(name), await openBookStore(name)];
    const book = await tabs[0].createBook({ ...input, title: '' }, drafts, video());
    const letters = [...'abcdefgh'];
    await Promise.all(letters.map((letter, i) => tabs[i % 2].update(book.id, (stored, pages) => ({ book: { ...stored, title: stored.title + letter }, pages }))));
    expect([...(await tabs[0].getBook(book.id))!.title].sort()).toEqual(letters);
  });
  it('does not bring back a book that was deleted', async () => {
    const store = await newStore();
    const book = await store.createBook(input, drafts, video());
    await store.deleteBook(book.id);
    const change = vi.fn((stored: Book, pages: Page[]) => ({ book: stored, pages }));
    expect(await store.update(book.id, change)).toBeUndefined();
    expect(change).not.toHaveBeenCalled();
    expect(await store.listBooks()).toEqual([]);
  });
  it('leaves the book as it was when the change fails', async () => {
    const store = await newStore();
    const book = await store.createBook(input, drafts, video());
    await expect(store.update(book.id, () => { throw new Error('no'); })).rejects.toThrow('no');
    expect(await store.getBook(book.id)).toEqual(book);
    expect(await store.getPages(book.id)).toHaveLength(2);
  });
});

describe('words that were typed in the last moment', () => {
  afterEach(() => vi.unstubAllGlobals());
  const twoBooks = async () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
    const store = await newStore();
    const [a, b] = [await store.createBook(input, drafts, video()), await store.createBook(input, drafts, video())];
    return { store, a, b, pageA: (await store.getPages(a.id))[1], pageB: (await store.getPages(b.id))[0] };
  };

  it('come back with their page on any screen, also when another book was written in since', async () => {
    const { store, a, b, pageA, pageB } = await twoBooks();
    keepTyping(pageA.id, 'My grandma has a gar ');
    keepTyping(pageB.id, 'We ran');
    expect((await store.getPages(b.id))[0].myEnglish).toBe('We ran');
    expect((await store.getPages(a.id)).map((p) => p.myEnglish)).toEqual([undefined, 'My grandma has a gar']);
    expect(unsavedTyping(pageA.id)).toBeUndefined();
    expect((await store.getPages(a.id))[1].myEnglish).toBe('My grandma has a gar');
  });
  it('are kept until the book has them, and not longer', async () => {
    const { store, a, pageA } = await twoBooks();
    const [first, second] = await store.getPages(a.id);
    keepTyping(pageA.id, 'My grandma');
    await store.update(a.id, (book) => ({ book, pages: [first, { ...second, myEnglish: 'My gran' }] })); // an older save
    expect(unsavedTyping(pageA.id)).toBe('My grandma');
    await store.update(a.id, (book) => ({ book, pages: [first, { ...second, myEnglish: 'My grandma' }] }));
    expect(unsavedTyping(pageA.id)).toBeUndefined();
  });
  it('go with their page and with their book, and with no other', async () => {
    const { store, a, b, pageA, pageB } = await twoBooks();
    keepTyping(pageA.id, 'My gran');
    keepTyping(pageB.id, 'We ran');
    await store.update(a.id, (book, pages) => ({ book, pages: pages.slice(0, 1) }));
    expect(unsavedTyping(pageA.id)).toBeUndefined();
    expect(unsavedTyping(pageB.id)).toBe('We ran');
    await store.deleteBook(b.id);
    expect(unsavedTyping(pageB.id)).toBeUndefined();
  });
});
