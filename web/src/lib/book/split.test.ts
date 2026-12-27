import { describe, expect, it } from 'vitest';
import { canSplit } from './assembler';
import { studentCheck } from './check';
import { applyChange } from './editor';
import { pencilBy } from './line';
import { choiceOf, mustPick } from './readings';
import type { Book, Page, Segment } from './types';

const book: Book = {
  id: 'b', title: 'Story', source: 'live', status: 'approved', createdAt: 1, videoId: 'v',
  recordingMime: 'video/mp4', durationMs: 20_000, models: { final: 'iris.5.view' },
};
const TEXT = 'We had soup. I helped. She laughed.';
const page = (over: Partial<Page> = {}): Page => ({
  id: 'p0', bookId: 'b', order: 0, startMs: 1_000, endMs: 10_000, irisText: TEXT, approvedText: TEXT, approved: false, segmentIds: ['s'], ...over,
});
const later = page({ id: 'p1', order: 1, startMs: 11_000, endMs: 13_000, irisText: 'Bye.', approvedText: 'Bye.', approved: true });
const says = (startMs: number, endMs: number, text: string): Segment => ({ id: text, startMs, endMs, text, status: 'final' });
const split = (p: Page, { atMs = 4_000, after = 1, secondReading }: { atMs?: number; after?: number; secondReading?: Segment[] } = {}) =>
  applyChange({ ...book, secondReading }, [p, later], { type: 'split', index: 0, atMs, after }, () => 'new');
const halves = (...args: Parameters<typeof split>) => {
  const r = split(...args);
  if (!r.ok) throw new Error(r.error);
  return r.pages;
};

describe('split', () => {
  it('makes two pages that meet at the cut, each with its own sentences', () => {
    const [a, b, c] = halves(page({ approved: true }));
    expect(a).toEqual(page({ endMs: 4_000, irisText: 'We had soup.', approvedText: 'We had soup.' }));
    expect(b).toEqual(page({ id: 'new', order: 1, startMs: 4_000, irisText: 'I helped. She laughed.', approvedText: 'I helped. She laughed.' }));
    expect(c).toEqual({ ...later, order: 2 });
    expect(halves(page(), { after: 2 }).map((p) => p.approvedText)).toEqual(['We had soup. I helped.', 'She laughed.', 'Bye.']);
  });
  it('takes the approval of the page and of the book away', () => {
    expect(split(page({ approved: true }))).toMatchObject({ changed: true, book: { status: 'draft' }, pages: [{ approved: false }, { approved: false }, { approved: true }] });
  });
  it('keeps the first draft whole on both pages when it has another number of sentences', () => {
    const irisText = 'We had soup and I helped.';
    expect(halves(page({ irisText })).slice(0, 2).map((p) => [p.irisText, pencilBy(p)])).toEqual([[irisText, 'teacher'], [irisText, 'teacher']]);
  });
  it('asks again on both pages when the page had an answer, and only then', () => {
    for (const authorCheck of ['yes', 'no', 'unsure'] as const) {
      expect(halves(page({ authorCheck, authorSaw: TEXT })).slice(0, 2).map(studentCheck)).toEqual(['again', 'again']);
    }
    expect(halves(page()).slice(0, 2).map(studentCheck)).toEqual([undefined, undefined]);
  });
  it.each<[string, Partial<Page>]>([
    ['ink', { inkText: 'Soup.' }], ['writing', { myEnglish: 'Soup.' }], ['words', { authorWords: 'Soup.' }],
    ['words that went into the English', { authorUsed: 'I helped.' }],
  ])('refuses a page with %s', (_, over) => {
    expect(split(page(over))).toEqual({ ok: false, error: 'has_writing' });
    expect(canSplit(page(over))).toBe(false);
  });
  it('refuses a half that is shorter than 700 ms, and a half without a sentence', () => {
    for (const atMs of [0, 1_699, 9_301, 15_000, NaN]) expect(split(page(), { atMs })).toEqual({ ok: false, error: 'bad_range' });
    for (const atMs of [1_700, 9_300]) expect(split(page(), { atMs }).ok).toBe(true);
    for (const after of [0, 3]) expect(split(page(), { after })).toEqual({ ok: false, error: 'bad_range' });
  });
  it('is offered for two sentences and room for two pages', () => {
    expect(canSplit(page())).toBe(true);
    expect(canSplit(page({ approvedText: 'We had soup.' }))).toBe(false);
    expect(canSplit(page({ endMs: 2_399 }))).toBe(false);
    expect(canSplit(page({ aslOnly: true }))).toBe(false);
  });
  it('makes three pages of three sentences, and merging brings the page back', () => {
    const first = split(page());
    if (!first.ok) throw new Error();
    const second = applyChange(first.book, first.pages, { type: 'split', index: 1, atMs: 7_000, after: 1 }, () => 'third');
    if (!second.ok) throw new Error();
    expect(second.pages.map((p) => [p.startMs, p.endMs, p.approvedText])).toEqual([
      [1_000, 4_000, 'We had soup.'], [4_000, 7_000, 'I helped.'], [7_000, 10_000, 'She laughed.'], [11_000, 13_000, 'Bye.'],
    ]);
    const back = [0, 0].reduce((now, index) => {
      const r = applyChange(now.book, now.pages, { type: 'merge', index });
      return r.ok ? r : now;
    }, second);
    expect(back.pages[0]).toMatchObject({ startMs: 1_000, endMs: 10_000, irisText: TEXT, approvedText: TEXT });
  });
});

/** The halves, merged again. */
const undone = (...args: Parameters<typeof split>) => {
  const r = split(...args);
  const back = r.ok && applyChange(r.book, r.pages, { type: 'merge', index: 0 });
  if (!back || !back.ok) throw new Error();
  return back.pages[0];
};

describe('merging the halves again', () => {
  it('brings a first draft back once that stood whole on both', () => {
    const p = page({ irisText: 'We had soup and I helped and she laughed.' });
    expect(undone(p)).toEqual(p);
  });
  it('keeps a sentence that was signed twice', () => {
    const p = page({ irisText: 'No. No.', approvedText: 'No. No.' });
    expect(undone(p)).toEqual(p);
  });
  it('brings the second reading back that could be given to neither half', () => {
    const p = page({ irisAgain: 'We had soap and he laughed.' });
    const secondReading = [says(1_300, 9_600, 'We had soap and he laughed.')];
    expect(halves(p, { secondReading }).some((h) => h.irisAgain)).toBe(false);
    expect(undone(p, { secondReading })).toEqual(p);
    expect(mustPick(undone(p, { secondReading }))).toBe(true);
  });
  it('does not turn an answer to the whole page into a yes', () => {
    for (const authorCheck of ['yes', 'no', 'unsure'] as const) {
      expect(studentCheck(undone(page({ authorCheck, authorSaw: TEXT })))).toBe('again');
    }
  });
});

describe('split with a second reading', () => {
  const second = [says(1_300, 3_700, 'We had soap.'), says(4_200, 6_500, 'I helped.'), says(7_000, 9_600, 'He laughed.')];
  const irisAgain = 'We had soap. I helped. He laughed.';

  it('deals it out again by its times', () => {
    const [a, b, c] = halves(page({ irisAgain }), { secondReading: second });
    expect([a, b].map(choiceOf)).toEqual([
      { first: 'We had soup.', second: 'We had soap.' }, { first: 'I helped. She laughed.', second: 'I helped. He laughed.' },
    ]);
    expect([a, b].every(mustPick)).toBe(true);
    expect(c.irisAgain).toBeUndefined();
  });
  it('gives neither page a sentence that covers both, and no page the words it has already', () => {
    expect(halves(page({ irisAgain: 'All.' }), { secondReading: [says(1_300, 9_600, 'All.')] }).some((p) => p.irisAgain)).toBe(false);
    const [a, b] = halves(page({ irisAgain }), { secondReading: [says(1_300, 3_700, 'we had soup'), ...second.slice(1)] });
    expect([a.irisAgain, b.irisAgain]).toEqual([undefined, 'I helped. He laughed.']);
  });
  it('lets the student pick again on each page', () => {
    const picked = page({ irisAgain, pick: 'first', authorCheck: 'yes', authorSaw: TEXT });
    expect(halves(picked, { secondReading: second }).slice(0, 2).map((p) => [p.pick, mustPick(p)])).toEqual([[undefined, true], [undefined, true]]);
  });
  it('gives no choice between one sentence and the whole first reading', () => {
    const picked = page({ irisText: 'We had soup and I helped.', irisAgain, approvedText: irisAgain, pick: 'second', authorCheck: 'yes', authorSaw: irisAgain });
    const [a, b] = halves(picked, { secondReading: second });
    expect([a, b].map((p) => [p.approvedText, pencilBy(p), choiceOf(p)])).toEqual([['We had soap.', 'iris', null], ['I helped. He laughed.', 'iris', null]]);
    expect(undone(picked, { secondReading: second }).approvedText).toBe(irisAgain);
  });
  it('leaves the English the AI\'s where it is the second reading, wherever the cut is', () => {
    const picked = page({ irisAgain, approvedText: irisAgain, pick: 'second', authorCheck: 'yes', authorSaw: irisAgain });
    const [a, b] = halves(picked, { atMs: 6_800, secondReading: second });
    expect([a, b].map(pencilBy)).toEqual(['iris', 'iris']);
    expect([a, b].map(choiceOf)).toEqual([
      { first: 'We had soup.', second: 'We had soap.' }, { first: 'I helped. She laughed.', second: 'I helped. He laughed.' },
    ]);
  });
});
