import type { BookStore } from './book/store';
import type { Book } from './book/types';
import type { revoke } from './share/shareClient';

/**
 * Stops the family links that still work, and then deletes. A book whose link cannot be stopped stays,
 * because it holds the only key to that link. Returns those books.
 */
export async function deleteEverything({ store, stop, now }: {
  store: Pick<BookStore, 'listBooks' | 'deleteBook' | 'deleteEverything'>; stop: typeof revoke; now: number;
}): Promise<Book[]> {
  const books = await store.listBooks();
  const stopped = await Promise.all(books.map(async ({ share }) => {
    if (!share || share.expiresAt <= now) return true;
    return stop(share.id, share.revokeToken).then(() => true, () => false);
  }));
  const kept = books.filter((_, i) => !stopped[i]);
  if (kept.length === 0) await store.deleteEverything();
  else for (const book of books) if (!kept.includes(book)) await store.deleteBook(book.id);
  return kept;
}
