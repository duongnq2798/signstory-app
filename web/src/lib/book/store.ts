import { openDB, type DBSchema } from 'idb';
import { draftsToPages } from './pages';
import type { Book, DraftPage, Page } from './types';
import { forgetAllTyping, forgetAllTypingOf, forgetTyping, unsavedTyping } from './unsaved';

type StoredVideo = { id: string; mime: string; data: ArrayBuffer };

interface SignStoryDB extends DBSchema {
  books: { key: string; value: Book; indexes: { byCreatedAt: number } };
  pages: { key: string; value: Page; indexes: { byBook: string } };
  videos: { key: string; value: StoredVideo };
}

export type NewBookInput = Pick<Book, 'title' | 'source' | 'recordingMime' | 'durationMs' | 'models'> & {
  authorNickname?: string; createdAt?: number; live?: Book['live']; timing?: Book['timing']; sample?: Book['sample']; noAi?: Book['noAi'];
  wantsBatch?: Book['wantsBatch']; wantsSecond?: Book['wantsSecond'];
};

/** A book and its pages, in order. */
export type BookAndPages = { book: Book; pages: Page[] };

export type BookStore = {
  createBook(input: NewBookInput, drafts: DraftPage[], video: Blob): Promise<Book>;
  getBook(id: string): Promise<Book | undefined>;
  listBooks(): Promise<Book[]>;
  /** With the words that were typed when the browser was closed in the middle of a sentence. */
  getPages(bookId: string): Promise<Page[]>;
  getVideo(videoId: string): Promise<Blob | undefined>;
  replacePages(bookId: string, pages: Page[]): Promise<void>;
  updateBook(book: Book): Promise<void>;
  /**
   * Changes a book as it is stored now, not as some tab remembers it: it reads, changes and writes in one transaction. The pages that
   * come back are all its pages. A book that was deleted is not written again; then the answer is undefined.
   */
  update(id: string, change: (book: Book, pages: Page[]) => BookAndPages): Promise<BookAndPages | undefined>;
  deleteBook(id: string): Promise<void>;
  deleteEverything(): Promise<void>;
  close(): void;
};

const inOrder = (pages: Page[]) => pages.sort((a, b) => a.order - b.order);

/** What the page keeps of a text from the writing box, see saveMyEnglish. */
const boxOf = (text: string) => text.trim() || undefined;

/** The pages whose last words stand in the database now. */
const areSaved = (pages: Page[]) => pages.filter((p) => { const typed = unsavedTyping(p.id); return typed !== undefined && boxOf(typed) === p.myEnglish; }).map((p) => p.id);

export async function openBookStore(dbName = 'signstory'): Promise<BookStore> {
  const db = await openDB<SignStoryDB>(dbName, 1, {
    upgrade(d) {
      d.createObjectStore('books', { keyPath: 'id' }).createIndex('byCreatedAt', 'createdAt');
      d.createObjectStore('pages', { keyPath: 'id' }).createIndex('byBook', 'bookId');
      d.createObjectStore('videos', { keyPath: 'id' });
    },
  });

  return {
    async createBook(input, drafts, video) {
      const id = crypto.randomUUID();
      const videoId = crypto.randomUUID();
      const { createdAt, ...rest } = input;
      const book: Book = { ...rest, id, videoId, status: 'draft', createdAt: createdAt ?? Date.now() };
      const pages = draftsToPages(id, drafts);
      const data = await video.arrayBuffer(); // read before the transaction: IDB transactions close on foreign awaits
      const tx = db.transaction(['books', 'pages', 'videos'], 'readwrite');
      await Promise.all([
        tx.objectStore('books').put(book),
        ...pages.map((p) => tx.objectStore('pages').put(p)),
        tx.objectStore('videos').put({ id: videoId, mime: video.type || input.recordingMime, data }),
        tx.done,
      ]);
      return book;
    },
    getBook: (id) => db.get('books', id),
    async listBooks() {
      return (await db.getAllFromIndex('books', 'byCreatedAt')).reverse();
    },
    async getPages(bookId) {
      const pages = inOrder(await db.getAllFromIndex('pages', 'byBook', bookId));
      const open = pages.filter((p) => unsavedTyping(p.id) !== undefined);
      if (open.length === 0) return pages;
      const tx = db.transaction('pages', 'readwrite'); // reads them again, because another save can have come first
      const whole = await Promise.all(open.map(async ({ id }) => {
        const page = await tx.store.get(id);
        const typed = unsavedTyping(id);
        if (page && typed !== undefined) await tx.store.put(Object.assign(page, { myEnglish: boxOf(typed) }));
        return page;
      }));
      await tx.done;
      forgetTyping(areSaved(whole.filter((p) => p !== undefined)));
      return pages.map((p) => whole.find((w) => w?.id === p.id) ?? p);
    },
    async getVideo(videoId) {
      const v = await db.get('videos', videoId);
      return v ? new Blob([v.data], { type: v.mime }) : undefined;
    },
    async replacePages(bookId, pages) {
      const tx = db.transaction('pages', 'readwrite');
      const existing = await tx.store.index('byBook').getAllKeys(bookId);
      await Promise.all([...existing.map((k) => tx.store.delete(k)), ...pages.map((p) => tx.store.put({ ...p, bookId })), tx.done]);
    },
    async updateBook(book) {
      await db.put('books', book);
    },
    async update(id, change) {
      const tx = db.transaction(['books', 'pages'], 'readwrite');
      const pageStore = tx.objectStore('pages');
      const [book, stored] = await Promise.all([tx.objectStore('books').get(id), pageStore.index('byBook').getAll(id)]);
      if (!book) return undefined;
      const pages = inOrder(stored);
      const next = change(book, pages);
      if (next.book === book && next.pages === pages) return next;
      const keep = new Set(next.pages.map((p) => p.id));
      const gone = pages.map((p) => p.id).filter((pageId) => !keep.has(pageId));
      await Promise.all([
        tx.objectStore('books').put(next.book),
        ...gone.map((pageId) => pageStore.delete(pageId)),
        ...next.pages.map((p) => pageStore.put(p)),
        tx.done,
      ]);
      forgetAllTypingOf(gone);
      forgetTyping(areSaved(next.pages));
      return next;
    },
    async deleteBook(id) {
      const book = await db.get('books', id);
      if (!book) return;
      const tx = db.transaction(['books', 'pages', 'videos'], 'readwrite');
      const pageKeys = await tx.objectStore('pages').index('byBook').getAllKeys(id);
      forgetAllTypingOf([id, ...pageKeys]);
      await Promise.all([
        tx.objectStore('books').delete(id),
        tx.objectStore('videos').delete(book.videoId),
        ...pageKeys.map((k) => tx.objectStore('pages').delete(k)),
        tx.done,
      ]);
    },
    async deleteEverything() {
      forgetAllTyping();
      const tx = db.transaction(['books', 'pages', 'videos'], 'readwrite');
      await Promise.all([tx.objectStore('books').clear(), tx.objectStore('pages').clear(), tx.objectStore('videos').clear(), tx.done]);
    },
    close: () => db.close(),
  };
}
