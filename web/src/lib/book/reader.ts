import type { SharedBook } from '../share/sharedBook';
import { coverLine, displayLine, madeOfLines } from './line';

/** The address of a page inside its book. `pages` are the pages of the story; the one after them says how the book was made. */
export const HOW = '#how';
export const hashOf = (at: number, pages: number): string => (at >= pages ? HOW : `#page-${at + 1}`);

/** The page that an address asks for, or null when the book has no such page. */
export function pageOfHash(hash: string, pages: number): number | null {
  if (hash === HOW) return pages;
  const number = Number(/^#page-(\d{1,4})$/.exec(hash)?.[1] ?? 0);
  return number >= 1 && number <= pages ? number - 1 : null;
}

/** Whom a reader can ask when a page is not clear. */
export function askLine(book: SharedBook): string {
  if (book.sample) return 'In a real book: ask the signer to show you this one.';
  return `Ask ${book.authorNickname || 'the signer'} to show you this one.`;
}

export const TEACHER_LINE = 'A teacher checked the English.';

/** The last page of a book. `teacher`: a teacher has approved every page. */
export function howLines(book: SharedBook, teacher: boolean): string[] {
  const signed = book.sample ? coverLine(book) : book.authorNickname && `Signed by ${book.authorNickname}.`;
  return [signed || null, ...madeOfLines(book), teacher ? TEACHER_LINE : null].filter((line) => line !== null);
}

const IN = { ink: 'in ink', pencil: 'in pencil', asl: 'told in ASL' };

/** The folds of the strip under the book: the cover, where the book can be closed, every page, and the last one. */
export function foldsOf(book: SharedBook, cover: boolean) {
  return [
    ...(cover ? [{ id: 'cover', name: 'Cover', mark: 'Cover', voice: 'board' as const }] : []),
    ...book.pages.map((page, i) => {
      const voice = displayLine(page).kind;
      return { id: `page-${i + 1}`, name: `Page ${i + 1}, ${IN[voice]}`, mark: String(i + 1), voice };
    }),
    { id: 'how', name: 'How this book was made', mark: 'How', voice: 'board' as const },
  ];
}
