import { dropSecondReading } from '../batch/secondReading';
import { openBookStore, type BookStore } from './store';

let storePromise: Promise<BookStore> | null = null;

type Listener = (bookId: string | null) => void;
const listeners = new Set<Listener>();
const tell = (bookId: string | null) => listeners.forEach((listener) => listener(bookId));
let channel: BroadcastChannel | null = null;

/** The other tabs of this browser. A browser without this shows the changes of another tab only after its own next change. */
function otherTabs(): BroadcastChannel | null {
  if (!channel && typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel('signstory');
    channel.onmessage = (e: MessageEvent<string | null>) => tell(e.data);
  }
  return channel;
}

/** Hears of every book that has changed on this device, in this tab or another one. Null stands for all of them. */
export function onStoredChange(listener: Listener): () => void {
  otherTabs();
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

const changed = (bookId: string | null) => {
  tell(bookId);
  otherTabs()?.postMessage(bookId);
};

function telling(store: BookStore): BookStore {
  return {
    ...store,
    async update(id, change) {
      let same = true;
      const now = await store.update(id, (book, pages) => {
        const next = change(book, pages);
        same = next.book === book && next.pages === pages;
        return next;
      });
      if (!same) changed(id);
      return now;
    },
    async deleteBook(id) {
      await store.deleteBook(id);
      changed(id);
    },
    async deleteEverything() {
      await store.deleteEverything();
      changed(null);
    },
  };
}

/** A deleted book is not read any more either, so nothing more of its video goes out. */
function endingReadings(store: BookStore): BookStore {
  return {
    ...store,
    deleteBook(id) {
      dropSecondReading(id);
      return store.deleteBook(id);
    },
    async deleteEverything() {
      for (const { id } of await store.listBooks()) dropSecondReading(id);
      await store.deleteEverything();
    },
  };
}

/** Browser singleton. Only call from client components. A failed open is not cached, so a later call retries. */
export function getBookStore(): Promise<BookStore> {
  if (!storePromise) {
    const p = openBookStore().then((store) => endingReadings(telling(store)));
    storePromise = p;
    p.catch(() => { if (storePromise === p) storePromise = null; });
  }
  return storePromise;
}
