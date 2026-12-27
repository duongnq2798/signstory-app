import { describe, expect, it } from 'vitest';
import type { SharedBook, SharedPage } from '../share/sharedBook';
import { bookCounts, changedLine, coverLine, displayLine, fromAi, lineLabel, madeOfLines, pencilBy, type Line } from './line';
import type { Page } from './types';

const page = (over: Partial<Page> = {}): Page => ({
  id: 'p', bookId: 'b', order: 0, startMs: 0, endMs: 900,
  irisText: 'A frog jumped on my foot.', approvedText: 'A frog jumped on my foot.', approved: false, segmentIds: ['seg_0'], ...over,
});
const shared = (over: Partial<SharedPage> = {}): SharedPage => ({ startMs: 0, endMs: 900, text: 'A frog jumped.', ...over });
const draft = shared();
const reworded = shared({ by: 'teacher' });
const words = shared({ by: 'student' });
const ink = shared({ ink: 'A tiny frog hopped onto my shoe!' });
const asl = shared({ text: '', asl: true });
const byHand = shared({ by: 'teacher', hand: true });
const book = (pages: SharedPage[], over: Partial<SharedBook> = {}): SharedBook => ({ title: 'Frog', videoMime: 'video/mp4', pages, ...over });
const maya = { authorNickname: 'Maya' };

describe('pencilBy', () => {
  it('is the AI while the English is its text, spaces aside', () => {
    expect(pencilBy(page())).toBe('iris');
    expect(pencilBy(page({ approvedText: ' A frog  jumped\non my foot. ' }))).toBe('iris');
  });
  it('is the student when the English is their words, and the teacher otherwise', () => {
    const own = { authorWords: 'The frog landed on my shoe.' };
    expect(pencilBy(page({ ...own, approvedText: 'The frog  landed on my shoe.' }))).toBe('student');
    expect(pencilBy(page({ ...own, approvedText: 'A frog jumped on my shoe.' }))).toBe('teacher');
    expect(pencilBy(page({ approvedText: 'A frog jumped on my shoe.' }))).toBe('teacher');
  });
  it('stays the student while the English is what went into it, whatever their box says now', () => {
    const used = { authorUsed: 'The frog landed on my shoe.', approvedText: 'The frog  landed on my shoe.' };
    expect(pencilBy(page(used))).toBe('student');
    expect(pencilBy(page({ ...used, authorWords: 'The frog landed on my shoes.' }))).toBe('student');
    expect(pencilBy(page({ ...used, approvedText: 'A frog landed on my shoe.' }))).toBe('teacher');
  });
  it.each(['authorWords', 'authorUsed'] as const)('is the student only while the English is made of whole lines of %s, in their order', (field) => {
    const by = (approvedText: string) => pencilBy(page({ [field]: 'We ran\nWe ran home.\nShe laughed', approvedText }));
    for (const theirs of ['We ran We ran home. She laughed', 'We ran home.', ' We ran\nShe  laughed ']) expect(by(theirs)).toBe('student');
    for (const mixed of ['We ran home', 'We ran fast She laughed', 'She laughed We ran', 'We ran We ran', '']) expect(by(mixed)).toBe('teacher');
  });
  it('is the AI when the student wrote the same words as the AI', () => {
    expect(pencilBy(page({ authorWords: 'A frog jumped on my foot.' }))).toBe('iris');
  });
  it('is the AI for both of its readings, also on a page added by hand', () => {
    const again = { irisAgain: 'A frog jumped on my shoe.' };
    expect(pencilBy(page(again))).toBe('iris');
    expect(pencilBy(page({ ...again, approvedText: 'A frog  jumped on my shoe.' }))).toBe('iris');
    expect(pencilBy(page({ ...again, approvedText: 'A frog landed on my shoe.' }))).toBe('teacher');
    expect(pencilBy(page({ ...again, irisText: '', approvedText: 'A frog jumped on my shoe.', byHand: true }))).toBe('iris');
    expect(pencilBy(page({ ...again, irisText: '', approvedText: '', byHand: true }))).toBe('teacher');
  });
  it('is never the AI on a page added by hand, not even without English', () => {
    expect(pencilBy(page({ byHand: true, irisText: '', approvedText: '' }))).toBe('teacher');
    expect(pencilBy(page({ byHand: true, irisText: '', approvedText: 'He ran.' }))).toBe('teacher');
    expect(pencilBy(page({ byHand: true, irisText: '', approvedText: 'He ran.', authorWords: 'He ran.' }))).toBe('student');
  });
});

describe('fromAi', () => {
  it('names the AI only where it drafted the English', () => {
    expect([draft, reworded, shared({ hand: true })].map(fromAi)).toEqual([true, true, true]); // the last one: its second reading
    expect([words, byHand, shared({ by: 'student', hand: true })].map(fromAi)).toEqual([false, false, false]);
  });
});

describe('displayLine', () => {
  it('shows ASL before ink, and ink before pencil', () => {
    expect(displayLine(shared({ asl: true, ink: 'It landed on me!' }))).toEqual({ kind: 'asl' });
    expect(displayLine(shared({ by: 'teacher', ink: 'It landed on me!' }))).toEqual({ kind: 'ink', text: 'It landed on me!' });
    expect(displayLine(reworded)).toEqual({ kind: 'pencil', text: 'A frog jumped.', by: 'teacher' });
    expect(displayLine(words)).toEqual({ kind: 'pencil', text: 'A frog jumped.', by: 'student' });
  });
  it('reads a page that does not say who wrote it as the AI draft', () => {
    expect(displayLine(draft)).toEqual({ kind: 'pencil', text: 'A frog jumped.', by: 'iris' });
  });
  it('says ASL for a page with no text at all', () => {
    expect(displayLine(shared({ text: ' ' }))).toEqual({ kind: 'asl' });
  });
});

describe('lineLabel', () => {
  const pencil = (by: 'iris' | 'student' | 'teacher'): Line => ({ kind: 'pencil', text: 'x', by });
  it.each<[Line, string | undefined, boolean, string]>([
    [{ kind: 'ink', text: 'x' }, 'Maya', false, "Maya's own English"],
    [{ kind: 'ink', text: 'x' }, 'Maya', true, "Maya's own English"],
    [{ kind: 'ink', text: 'x' }, undefined, true, "The student's own English"],
    [pencil('iris'), 'Maya', false, 'AI draft'],
    [pencil('iris'), 'Maya', true, 'AI draft, checked by a teacher'],
    [pencil('student'), 'Maya', false, "In Maya's words"],
    [pencil('student'), 'Maya', true, "In Maya's words, checked by a teacher"],
    [pencil('student'), undefined, false, "In the student's words"],
    [pencil('student'), undefined, true, "In the student's words, checked by a teacher"],
    [pencil('teacher'), 'Maya', false, 'Changed by a teacher'],
    [pencil('teacher'), 'Maya', true, 'Changed and checked by a teacher'],
    [{ kind: 'asl' }, 'Maya', true, 'This page is told in ASL.'],
  ])('%j by %s, checked: %s', (line, name, checked, label) => {
    expect(lineLabel(line, { name, checked })).toBe(label);
  });
});

describe('bookCounts', () => {
  it('counts what each page shows and where it came from', () => {
    const inkOverReworded = shared({ by: 'teacher', ink: 'It landed on me!' });
    expect(bookCounts([draft, reworded, words, inkOverReworded, asl, byHand, shared({ text: '', hand: true, asl: true })])).toEqual({
      total: 7, drafted: 5, changed: 2, ink: 1, english: 5, byHand: 2, asl: 2,
    });
  });
  it("does not count the student's words as a teacher's change, nor a page added by hand as an AI draft", () => {
    expect(bookCounts([words, byHand])).toMatchObject({ drafted: 1, changed: 0, byHand: 1 });
  });
  it('is all zeros without pages', () => {
    expect(bookCounts([])).toEqual({ total: 0, drafted: 0, changed: 0, ink: 0, english: 0, byHand: 0, asl: 0 });
  });
  it('gives the sentence about the teacher', () => {
    expect(changedLine(bookCounts([reworded, reworded, draft, words, ink, asl]))).toBe('The teacher changed 2 of 6 AI drafts.');
  });
});

describe('coverLine', () => {
  it.each<[string, SharedBook, string | null]>([
    ['a sample', book([ink], { sample: true }), "Signed by Sign-Speak's avatar, not a person."],
    ['all English in ink', book([ink, ink], maya), 'Signed and written by Maya'],
    ['all English in ink, next to a page in ASL', book([ink, asl], maya), 'Signed and written by Maya'],
    ['all English in ink, no name', book([ink]), 'Signed and written by the student'],
    ['some ink', book([ink, ink, ink, ink, draft, asl], maya), 'Signed by Maya. 4 of 6 pages written by Maya.'],
    ['some ink, no name', book([ink, ink, ink, ink, draft, asl]), '4 of 6 pages written by the student.'],
    ['no ink', book([draft], maya), 'Signed by Maya'],
    ['no ink, no name', book([draft]), null],
    ['only pages in ASL', book([asl], maya), 'Signed by Maya'],
  ])('%s', (_what, b, line) => {
    expect(coverLine(b)).toBe(line);
  });
});

describe('madeOfLines', () => {
  it('says everything that is true, in order', () => {
    expect(madeOfLines(book([reworded, shared({ by: 'teacher', ink: 'It landed on me!' }), ink, ink, ink, draft, byHand, asl], { ...maya, checkedByStudent: true }))).toEqual([
      'Drafted by IRIS 5.',
      'The teacher changed 2 of 7 AI drafts.',
      "4 of 8 pages are in Maya's own English.",
      '1 page was added by hand.',
      '1 page is told in ASL alone.',
      'Maya compared every page with the signing.',
    ]);
  });
  it('says "the student" without a name, and counts in the plural', () => {
    expect(madeOfLines(book([ink, ink, byHand, byHand, asl, asl], { checkedByStudent: true }))).toEqual([
      'Drafted by IRIS 5.',
      "2 of 6 pages are in the student's own English.",
      '2 pages were added by hand.',
      '2 pages are told in ASL alone.',
      'The student compared every page with the signing.',
    ]);
  });
  it('says only that the AI drafted it when nobody changed anything', () => {
    expect(madeOfLines(book([draft, draft], maya))).toEqual(['Drafted by IRIS 5.']);
  });
  it('does not name the AI when every page was added by hand', () => {
    expect(madeOfLines(book([byHand]))).toEqual(['1 page was added by hand.']);
  });
  it('keeps its grammar for one page', () => {
    expect(madeOfLines(book([ink, draft], maya))).toContain("1 of 2 pages is in Maya's own English.");
    expect(madeOfLines(book([shared({ by: 'teacher', ink: 'It landed on me!' })], maya))).toEqual([
      'Drafted by IRIS 5.', 'The teacher changed 1 of 1 AI draft.', "1 of 1 page is in Maya's own English.",
    ]);
  });
});
