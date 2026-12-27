import { toSharedPage } from '../share/sharedBook';
import type { BookChange } from './editor';
import { displayLine } from './line';
import { sameText } from './review';
import type { Page } from './types';

/** Where Write opens: at the page in the address (`#page-3`), else at the first page that is still in pencil, else at the first one. */
export function startPage(pages: Page[], hash: string): number {
  const asked = Number(/^#page-(\d+)$/.exec(hash)?.[1]) - 1;
  if (pages[asked]) return asked;
  return Math.max(0, pages.findIndex((p) => displayLine(toSharedPage(p)).kind === 'pencil'));
}

/** What the black button does: `back` when the words in the box already stand in the book. */
export function pressOf(page: Page, text: string): 'write' | 'update' | 'back' {
  if (displayLine(toSharedPage(page)).kind !== 'ink') return 'write';
  return sameText(page.inkText ?? '', text) ? 'back' : 'update';
}

/** One finished sentence. Then the English under the cover can be seen, and it gives nothing away any more. */
export const isFinished = (text: string) => /[\p{L}\p{N}][^]*[.!?…]["'”’)]*\s*$/u.test(text);

/**
 * Puts the words into the book. A page told in ASL shows its English again. When it has none, the student's sentence is
 * the English that the teacher checks, too: without it, nobody could approve the page.
 */
export function inkChanges(page: Page, index: number, text: string): BookChange[] {
  const own: BookChange[] = [{ type: 'authorWords', index, text }, { type: 'useAuthorWords', index }];
  return [
    { type: 'myEnglish', index, text },
    ...(page.aslOnly ? [{ type: 'aslOnly', index, on: false } as const] : []),
    ...(sameText(page.approvedText, '') ? own : []),
    { type: 'ink', index },
  ];
}

/** Back to pencil. The box stays as the student sees it, and an empty one gets the ink. */
export const pencilChanges = (index: number, text: string): BookChange[] =>
  [{ type: 'unink', index }, ...(text.trim() ? [{ type: 'myEnglish', index, text } as const] : [])];
