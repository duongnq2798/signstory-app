import { MODELS } from '../config';
import { studentCheck } from './check';
import { choiceOf, mustPick, shownReading } from './readings';
import { sameText } from './review';
import type { Book, Page } from './types';

const isOpen = (p: Page) => { const said = studentCheck(p); return said === undefined || said === 'again'; };

/** The next page without a current answer, going round once. -1 when every page has one. The page that was just left does not count. */
export function nextToAnswer(pages: Page[], after = -1): number {
  const open = pages.flatMap((p, i) => (i !== after && isOpen(p) ? [i] : []));
  return open.find((i) => i > after) ?? open[0] ?? -1;
}

/** What "The other pages are right" speaks for: pages with English that nobody has said anything about, and nothing to pick. */
export const restIsRight = (pages: Page[]): number[] =>
  pages.flatMap((p, i) => (studentCheck(p) === undefined && !p.aslOnly && !sameText(p.approvedText, '') && !mustPick(p) ? [i] : []));

/** The other sentence of a page that had its yes before the second reading came. On an open page the two stand side by side. */
export function alsoWrote(p: Page): string | null {
  const choice = choiceOf(p);
  if (!choice || p.pick || studentCheck(p) !== 'yes') return null;
  return (shownReading(p) === 'second' ? choice.first : choice.second) || null;
}

/** Why a book has no sentences. */
export function emptyReason(book: Book): string {
  if (book.noAi) return 'This story has no English yet. Your video is saved.';
  const live = book.models.final !== MODELS.batch && book.live;
  if (live === 'not_started') return 'Live translation did not start, so this story has no English yet. Your video is saved.';
  if (live === 'partial') return 'Live translation did not finish, so this story has no English yet. Your video is saved.';
  return 'IRIS 5 found no sentences. This is still your story.';
}
