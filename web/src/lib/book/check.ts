import type { ChangeError } from './editor';
import { changePage } from './pages';
import { capText, sameText } from './review';
import type { Page, StudentAnswer } from './types';

/** What the student says about the English as it is now. An answer to another wording does not count any more. */
export function studentCheck(p: Page): StudentAnswer | 'again' | undefined {
  if (!p.authorCheck) return undefined;
  return p.authorSaw !== undefined && sameText(p.authorSaw, p.approvedText) ? p.authorCheck : 'again';
}

/** Why a teacher cannot approve this page yet. A page told in ASL shows no English, so there is nothing to ask about. */
export function approvalBlock(p: Page): ChangeError | null {
  if (p.aslOnly) return null;
  if (sameText(p.approvedText, '')) return 'empty_sentence';
  const check = studentCheck(p);
  if (check === 'no') return 'student_says_no';
  return check === 'again' ? 'ask_student' : null;
}

export function checkedByStudent(pages: Page[]): boolean {
  return pages.length > 0 && pages.every((p) => studentCheck(p) === 'yes');
}

/** An answer without its wording: the student looks again, whatever the English says. */
export const ASK_AGAIN = { authorCheck: 'unsure', authorSaw: undefined } satisfies Partial<Page>;

export function answerPage(pages: Page[], index: number, answer: StudentAnswer): Page[] {
  return changePage(pages, index, (p) => ({
    authorCheck: answer, authorSaw: p.approvedText, approved: p.approved && answer !== 'no',
  }));
}

export function saveAuthorWords(pages: Page[], index: number, text: string): Page[] {
  return changePage(pages, index, (p) => {
    const words = capText(text, p.authorWords).trim() || undefined;
    return words === p.authorWords ? {} : { authorWords: words, authorPart: undefined };
  });
}

/** The student's words as the English of a page. They wrote them, so that is their yes; the teacher still has to approve. */
export const asEnglish = (words: string) => ({
  approvedText: words, approved: false, authorUsed: words, authorCheck: 'yes', authorSaw: words,
}) satisfies Partial<Page>;

/** Without words nothing changes. Words for half of a merged page are no yes to the whole page, so the student looks again. */
export function takeAuthorWords(pages: Page[], index: number): Page[] {
  return changePage(pages, index, ({ authorWords: words, authorPart }) =>
    (words ? { ...asEnglish(words), ...(authorPart && ASK_AGAIN) } : {}));
}
