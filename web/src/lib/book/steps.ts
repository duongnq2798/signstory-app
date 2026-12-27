import { toSharedPage } from '../share/sharedBook';
import { studentCheck } from './check';
import { bookCounts } from './line';
import type { Book, Page } from './types';

export type StepId = 'check' | 'review' | 'write' | 'share';
export type Step = { id: StepId; label: string; turn: string; done: boolean; left: string | null };

/** "1 page has no answer yet." or "3 pages have no answer yet.", and nothing when no page is left. */
const pagesLeft = (n: number, one: string, many: string) => (n === 0 ? null : n === 1 ? `1 page ${one} yet.` : `${n} pages ${many} yet.`);

/** The way of a book, always in this order. Only sharing waits for something: the teacher's approval of every page. */
export function stepsOf(book: Book, pages: Page[]): Step[] {
  const unanswered = pages.filter((p) => { const a = studentCheck(p); return a === undefined || a === 'again'; }).length;
  const open = pages.filter((p) => !p.approved).length;
  const { ink, english } = bookCounts(pages.map(toSharedPage));
  const any = pages.length > 0;
  return [
    { id: 'check', label: 'Check', turn: "The student's turn", done: any && unanswered === 0, left: pagesLeft(unanswered, 'has no answer', 'have no answer') },
    { id: 'review', label: 'Review', turn: "The teacher's turn", done: any && open === 0, left: pagesLeft(open, 'is not approved', 'are not approved') },
    { id: 'write', label: 'Write', turn: "The student's turn", done: english > 0 && ink === english, left: english ? `${ink} of ${english} ${english === 1 ? 'page is' : 'pages are'} in ink.` : null },
    { id: 'share', label: 'Share', turn: 'Together', done: !!book.share, left: null },
  ];
}

export function nextStep(book: Book, pages: Page[]): StepId | null {
  return stepsOf(book, pages).find((s) => !s.done)?.id ?? null;
}

export const NEXT_LABEL: Record<StepId | 'read', string> = {
  check: 'Next: check the English',
  review: 'Next: teacher review',
  write: 'Next: write it in your own words',
  share: 'Next: share with family',
  read: 'Read the book',
};

export function hrefOf(bookId: string, id: StepId | 'read'): string {
  const book = `/book/${encodeURIComponent(bookId)}`;
  return id === 'read' ? book : `${book}/${id}`;
}
