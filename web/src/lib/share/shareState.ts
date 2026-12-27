import type { Book, Page, ShareInfo } from '../book/types';
import { toSharedBook, type SharedBook } from './sharedBook';

/** `shown` is what the family sees: before sharing what would be sent, and as long as the link works what was sent. */
export type ShareState =
  | { kind: 'empty'; shown: SharedBook }
  | { kind: 'unapproved'; shown: SharedBook }
  | { kind: 'ready'; shown: SharedBook; endedAt?: number }
  | { kind: 'live'; shown: SharedBook; share: ShareInfo; changed: boolean };

const same = (a: SharedBook, b: SharedBook) => JSON.stringify(a) === JSON.stringify(b);

export function shareState(book: Book, pages: Page[], now = Date.now()): ShareState {
  const { share } = book;
  const current = toSharedBook(book, pages);
  if (share && now < share.expiresAt) {
    // An older link did not keep what was sent. Then only an edit that took the approval away can be seen.
    const changed = share.book ? !same(share.book, current) : book.status !== 'approved';
    return { kind: 'live', shown: share.book ?? current, share, changed };
  }
  if (pages.length === 0) return { kind: 'empty', shown: current };
  if (book.status !== 'approved') return { kind: 'unapproved', shown: current };
  return { kind: 'ready', shown: current, endedAt: share?.expiresAt };
}
