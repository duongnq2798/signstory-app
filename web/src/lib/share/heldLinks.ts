import { getBookStore } from '../book/storeClient';
import { takeBackLeftovers } from './shareClient';

/** Ends the links that no saved book holds. Where the books cannot be read, it leaves every link alone. */
export async function endLostLinks(o: { all?: boolean } = {}): Promise<void> {
  try {
    const books = await (await getBookStore()).listBooks();
    await takeBackLeftovers(books.map((b) => b.share?.id), o);
  } catch {
    // The next visit tries again.
  }
}
