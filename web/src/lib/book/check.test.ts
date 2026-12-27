import { describe, expect, it } from 'vitest';
import { approvalBlock, checkedByStudent, studentCheck } from './check';
import type { Page } from './types';

const SAW = 'A frog jumped on my shoe.';
const page = (over: Partial<Page> = {}): Page => ({
  id: 'p', bookId: 'b', order: 0, startMs: 0, endMs: 900,
  irisText: 'A frog jumped on my foot.', approvedText: SAW, approved: false, segmentIds: ['seg_0'], ...over,
});
/** The student answered while SAW was on screen. */
const said = (authorCheck: Page['authorCheck'], over: Partial<Page> = {}) => page({ authorCheck, authorSaw: SAW, ...over });

describe('studentCheck', () => {
  it('is undefined while the student has not answered', () => {
    expect(studentCheck(page())).toBeUndefined();
  });
  it.each(['yes', 'no', 'unsure'] as const)('gives the answer "%s" while the English is the wording they saw', (answer) => {
    expect(studentCheck(said(answer))).toBe(answer);
  });
  it('does not count spaces and line breaks as another wording', () => {
    expect(studentCheck(said('yes', { approvedText: '  A frog  jumped\n on my shoe. ' }))).toBe('yes');
  });
  it.each(['yes', 'no', 'unsure'] as const)('asks again when the wording changed after "%s"', (answer) => {
    expect(studentCheck(said(answer, { approvedText: 'Two frogs jumped on my shoe.' }))).toBe('again');
  });
  it('asks again when it is not known which wording they saw, also without English', () => {
    expect(studentCheck(page({ authorCheck: 'unsure' }))).toBe('again');
    expect(studentCheck(page({ authorCheck: 'yes', approvedText: '' }))).toBe('again');
  });
});

describe('approvalBlock', () => {
  const other = { approvedText: 'Two frogs jumped on my shoe.' };
  it.each<[string, Page, ReturnType<typeof approvalBlock>]>([
    ['nobody asked the student', page(), null],
    ['the student said yes', said('yes'), null],
    ['the student is not sure', said('unsure'), null],
    ['there is no English', page({ approvedText: ' \n ' }), 'empty_sentence'],
    ['there is no English after a no', said('no', { approvedText: '' }), 'empty_sentence'],
    ['the student said no', said('no'), 'student_says_no'],
    ['the English changed after a yes', said('yes', other), 'ask_student'],
    ['the English changed after a no', said('no', other), 'ask_student'],
    ['the page is told in ASL and has no English', page({ aslOnly: true, approvedText: '' }), null],
    ['the page is told in ASL and the student said no to its hidden English', said('no', { aslOnly: true }), null],
    ['the page is told in ASL and its hidden English changed', said('yes', { aslOnly: true, ...other }), null],
  ])('when %s', (_when, p, expected) => {
    expect(approvalBlock(p)).toBe(expected);
  });
});

describe('checkedByStudent', () => {
  it('needs a page, and a current yes on every page', () => {
    expect(checkedByStudent([])).toBe(false);
    expect(checkedByStudent([said('yes'), said('yes')])).toBe(true);
  });
  it.each<[string, Page]>([
    ['was never asked', page()],
    ['said no', said('no')],
    ['is not sure', said('unsure')],
    ['said yes to another wording', said('yes', { approvedText: 'Two frogs.' })],
  ])('is false when the student %s on one page', (_what, p) => {
    expect(checkedByStudent([said('yes'), p])).toBe(false);
  });
});
