import { beforeEach, describe, expect, it, vi } from 'vitest';

const openBookStore = vi.fn();
vi.mock('./store', () => ({ openBookStore: () => openBookStore() }));
const dropSecondReading = vi.fn();
vi.mock('../batch/secondReading', () => ({ dropSecondReading: (id: string) => dropSecondReading(id) }));

describe('getBookStore', () => {
  beforeEach(() => { vi.resetModules(); openBookStore.mockReset(); });

  it('retries after a failed open instead of caching the rejection', async () => {
    const { getBookStore } = await import('./storeClient');
    openBookStore.mockRejectedValueOnce(new Error('idb blocked'));
    await expect(getBookStore()).rejects.toThrow('idb blocked');
    const store = { ok: true };
    openBookStore.mockResolvedValueOnce(store);
    await expect(getBookStore()).resolves.toEqual(expect.objectContaining(store));
  });

  it('caches a successful open', async () => {
    const { getBookStore } = await import('./storeClient');
    openBookStore.mockResolvedValue({ ok: true });
    await getBookStore(); await getBookStore();
    expect(openBookStore).toHaveBeenCalledTimes(1);
  });

  it('tells this tab and the others which book has changed, and only when it has', async () => {
    const { getBookStore, onStoredChange } = await import('./storeClient');
    const now = { book: { id: 'a' }, pages: [] };
    openBookStore.mockResolvedValue({
      update: async (_: string, change: (book: unknown, pages: unknown) => unknown) => change(now.book, now.pages),
      deleteBook: async () => {}, deleteEverything: async () => {}, listBooks: async () => [],
    });
    const [heard, otherTab] = [vi.fn(), new BroadcastChannel('signstory')];
    const there: unknown[] = [];
    otherTab.onmessage = (e) => there.push(e.data);
    const stop = onStoredChange(heard);
    const store = await getBookStore();
    await store.update('a', (book, pages) => ({ book, pages }));
    expect(heard).not.toHaveBeenCalled();
    await store.update('a', (book, pages) => ({ book: { ...book }, pages }));
    await store.deleteBook('b');
    await store.deleteEverything();
    expect(heard.mock.calls).toEqual([['a'], ['b'], [null]]);
    await vi.waitFor(() => expect(there).toEqual(['a', 'b', null]));
    otherTab.postMessage('c');
    await vi.waitFor(() => expect(heard).toHaveBeenLastCalledWith('c'));
    stop();
    otherTab.close();
  });

  it('ends the second reading of a book that is deleted, one book or all of them', async () => {
    const { getBookStore } = await import('./storeClient');
    dropSecondReading.mockReset();
    const [deleteBook, deleteEverything] = [vi.fn(async () => {}), vi.fn(async () => {})];
    openBookStore.mockResolvedValue({ deleteBook, deleteEverything, listBooks: async () => [{ id: 'a' }, { id: 'b' }] });
    const store = await getBookStore();
    await store.deleteBook('a');
    expect(dropSecondReading.mock.calls).toEqual([['a']]);
    expect(deleteBook).toHaveBeenCalledWith('a');
    await store.deleteEverything();
    expect(dropSecondReading.mock.calls).toEqual([['a'], ['a'], ['b']]);
    expect(deleteEverything).toHaveBeenCalledTimes(1);
  });
});
