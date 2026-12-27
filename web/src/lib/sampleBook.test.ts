import { describe, expect, it } from 'vitest';
import { bookCounts } from './book/line';
import { SAMPLE_PAGES, SAMPLE_RUN, runDate, sampleBook, samplePages } from './sampleBook';

const at = (irisText: string, irisAgain?: string) => ({ startMs: 0, endMs: 1_000, still: '/x.jpg', irisText, ...(irisAgain && { irisAgain }) });
const run = (second: ReturnType<typeof at>, third = at('My cousin Thea found him.')) => samplePages([at('My dog Rocky escaped.'), second, third, at('Now Rocky sleeps.')]);

describe('the pages of the sample book', () => {
  it('shows what the run says about a page, and stages no mistake', () => {
    expect(run(at('We looked for him at Maple Lake.'))[1]).toMatchObject({ task: 'checked', text: 'We looked for him at Maple Lake.' });
    expect(run(at('We are looking on Maple Lane.'))[1]).toMatchObject({ task: 'changed', text: 'We looked for him at Maple Lake.', irisText: 'We are looking on Maple Lane.' });
    expect(run(at('We are looking on Maple Lane.', 'We looked at Mabel Lake.'))[1]).toMatchObject({ task: 'changed' });
  });
  it('lets the visitor choose only where one of two readings is right', () => {
    const lake = at('We looked for him at Maple Lake.');
    expect(run(lake, at('My cousin Chess found him.', 'My cousin Thea found him.'))[2]).toMatchObject({ task: 'choose', text: 'My cousin Thea found him.', known: 'The signer spelled T-H-E-A. Only the signer can know.' });
    expect(run(lake, at('My cousin Thea found him.', 'My cousin Chess found him.'))[2]).toMatchObject({ task: 'choose', text: 'My cousin Thea found him.' });
    expect(run(lake, at('My cousin Thea found her.', 'My cousin Thea found him.'))[2]).toMatchObject({ task: 'choose', text: 'My cousin Thea found him.', known: expect.stringMatching(/^ASL points\..* Only the signer knows: the second is right\.$/) });
    expect(run(lake, at('My cousin Thea found her.', 'My cousin Chess found him.'))[2]).toMatchObject({ task: 'changed', text: 'My cousin Thea found him under a bridge.' });
    expect(run(lake, at('Thea found him.', 'Thea found him there.'))[2].task).toBe('checked');
    expect(run(at('On Maple Lane.', 'At Maple Lake.'))[1]).toMatchObject({ task: 'choose', known: expect.stringContaining('Maple Lake') });
  });
  it('is a REAL run, and shows all that can happen to a page', () => {
    expect(SAMPLE_RUN).toMatchObject({ about: expect.stringMatching(/^REAL:/) });
    expect(SAMPLE_RUN.jobs.length).toBeGreaterThan(0);
    expect(SAMPLE_PAGES.map((p) => p.task)).toEqual(['write', 'changed', 'choose', 'ink']);
  });
  it('begins with the page the visitor writes, and ends in ink', () => {
    expect(SAMPLE_PAGES.map((p) => p.irisText)).toEqual(SAMPLE_RUN.pages.map((p) => p.irisText));
  });
});

describe('the sample as a book', () => {
  it('has the sentence of the visitor on page 1, in ink', () => {
    expect(bookCounts(sampleBook(SAMPLE_PAGES, null).pages).ink).toBe(1);
    const book = sampleBook(SAMPLE_PAGES, 'Rocky was gone.');
    expect(book.pages[0]).toMatchObject({ ink: 'Rocky was gone.', text: SAMPLE_RUN.pages[0].irisText });
    expect(bookCounts(book.pages).ink).toBe(2);
    expect(book).toMatchObject({ sample: true });
    expect(book.authorNickname).toBeUndefined();
  });
  it('gives the day of the run in every time zone', () => expect(runDate('2026-12-27')).toBe('December 27, 2026'));
});
