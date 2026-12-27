import { describe, expect, it } from 'vitest';
import { mergeWithNext } from './assembler';
import { approvalBlock, saveAuthorWords, studentCheck, takeAuthorWords } from './check';
import { pencilBy } from './line';
import { editText } from './review';
import { nextToApprove, waitingWith } from './reviewing';
import type { Page, StudentAnswer } from './types';

const page = (i: number, over: Partial<Page> = {}): Page => ({
  id: `p${i}`, bookId: 'b', order: i, startMs: i * 1000, endMs: i * 1000 + 900,
  irisText: `Iris ${i}.`, approvedText: `Iris ${i}.`, approved: false, segmentIds: [], ...over,
});
const said = (i: number, authorCheck: StudentAnswer, over: Partial<Page> = {}) => page(i, { authorCheck, authorSaw: `Iris ${i}.`, ...over });
const book = (...approved: number[]) => [0, 1, 2, 3].map((i) => page(i, { approved: approved.includes(i) }));

describe('nextToApprove', () => {
  it('starts with the first page that is not approved', () => {
    expect(nextToApprove(book())).toBe(0);
    expect(nextToApprove(book(0, 1))).toBe(2);
  });
  it('goes on behind a page, and then to what was left out before it', () => {
    expect(nextToApprove(book(1), 2)).toBe(2);
    expect(nextToApprove(book(1, 2, 3), 4)).toBe(0);
    expect(nextToApprove(book(0, 2, 3), 2)).toBe(1);
  });
  it('is -1 when none is left', () => {
    expect(nextToApprove(book(0, 1, 2, 3))).toBe(-1);
    expect(nextToApprove([])).toBe(-1);
  });
});

describe('waitingWith', () => {
  it('names the pages with a current answer that the teacher has not approved', () => {
    const pages = [said(0, 'no'), said(1, 'unsure', { approved: true }), said(2, 'no', { approvedText: 'Other.' }), said(3, 'unsure'), said(4, 'no', { aslOnly: true }), said(5, 'yes')];
    expect(waitingWith(pages, 'no')).toEqual([0]);
    expect(waitingWith(pages, 'unsure')).toEqual([3]);
  });
});

describe('words for half a page', () => {
  const words = 'A frog jumped.';
  const half = () => mergeWithNext([said(0, 'no', { authorWords: words }), said(1, 'yes')], 0);
  it.each([
    ['the first', { authorWords: words }, {}, true],
    ['the second', {}, { authorWords: words }, true],
    ['both', { authorWords: words }, { authorWords: words }, undefined],
    ['none', {}, {}, undefined],
    ['both, and one of them had words for its half', { authorWords: words, authorPart: true as const }, { authorWords: words }, true],
  ])('are marked when a merged page has words of %s', (_who, a, b, part) => {
    expect(mergeWithNext([page(0, a), page(1, b)], 0)[0].authorPart).toBe(part);
  });
  it('are no yes to the whole page, so the student looks again', () => {
    const [p] = takeAuthorWords(half(), 0);
    expect(p).toMatchObject({ approvedText: words, approved: false });
    expect(studentCheck(p)).toBe('again');
    expect(approvalBlock(p)).toBe('ask_student');
    expect(pencilBy(p)).toBe('student');
  });
  it('are for the whole page once the student has saved new ones, and not when the same ones are saved', () => {
    expect(saveAuthorWords(half(), 0, `${words} `)[0].authorPart).toBe(true);
    const fresh = saveAuthorWords(half(), 0, 'A frog jumped and we laughed.');
    expect(fresh[0]).not.toHaveProperty('authorPart');
    expect(studentCheck(takeAuthorWords(fresh, 0)[0])).toBe('yes');
  });
});

describe("the student's words, typed in by the teacher", () => {
  const typed = (p: Page, text: string) => editText([p], 0, text)[0];
  const words = 'A frog jumped.\nWe laughed.';
  it('stay the student’s and are their yes, as when they are taken with one press', () => {
    const p = typed(said(0, 'no', { authorWords: words }), 'A frog jumped.  We laughed.');
    expect([studentCheck(p), pencilBy(p), approvalBlock(p)]).toEqual(['yes', 'student', null]);
    expect(pencilBy({ ...p, authorWords: undefined })).toBe('student');
  });
  it('are no yes when a line is missing, or when they were for half a page', () => {
    for (const p of [typed(said(0, 'no', { authorWords: words }), 'We laughed.'), typed(said(0, 'no', { authorWords: words, authorPart: true }), 'A frog jumped. We laughed.')]) {
      expect([studentCheck(p), pencilBy(p)]).toEqual(['again', 'student']);
    }
  });
  it('are the teacher’s sentence as soon as another word stands in it', () => {
    const p = typed(typed(said(0, 'no', { authorWords: words }), 'A frog jumped. We laughed.'), 'A frog jumped. We laughed a lot.');
    expect([studentCheck(p), pencilBy(p)]).toEqual(['again', 'teacher']);
  });
  it('do not turn an empty page into an answer', () => {
    expect(studentCheck(typed(page(0, { authorWords: words }), ''))).toBeUndefined();
  });
});
