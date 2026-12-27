import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { Page } from '@/lib/book/types';
import { FoldedLine } from './FoldedLine';

const A = 'We found him.';
const page = (over: Partial<Page> = {}): Page => ({
  id: 'p', bookId: 'b', order: 0, startMs: 0, endMs: 900, irisText: A, approvedText: A, approved: false, segmentIds: [], ...over,
});
const said = (authorCheck: Page['authorCheck'], authorSaw = A) => ({ authorCheck, authorSaw });
const words = (p: Page, asking = false) =>
  renderToStaticMarkup(<FoldedLine page={p} number={2} asking={asking} onOpen={vi.fn()} />).replace(/<[^>]+>/g, '|').replaceAll('&#x27;', "'").split('|').filter(Boolean).join(' ');

describe('FoldedLine', () => {
  it('shows the sentence, the answer in words and the way back', () => {
    expect(words(page(said('yes')))).toBe(`Page  2 ${A} You said: Yes, I signed that Change`);
    expect(words(page(said('no')))).toContain('You said: Not quite Change');
    expect(words(page(said('unsure')))).toContain("You said: I'm not sure Change");
    expect(words(page({ ...said('yes'), irisAgain: 'We found her.', pick: 'first' }))).toContain('You picked this sentence. Change');
    expect(words(page({ ...said('no'), aslOnly: true }))).toBe('Page  2 This page is told in ASL. Change');
  });
  it("shows the student's own words, because the line above them is still the AI's", () => {
    expect(words(page({ ...said('no'), authorWords: 'We found her!' }))).toContain('Change You wrote: We found her!');
    expect(words(page({ ...said('yes'), authorWords: 'We found her!' }))).not.toContain('You wrote');
  });
  it('claims no answer where there is none, or where the English has changed', () => {
    expect(words(page())).toBe(`Page  2 ${A}`);
    expect(words(page(said('yes', 'Other words.')))).toBe(`Page  2 ${A}`);
  });
  it('gives a yes from before the second reading its line, and asks when no other page does', () => {
    expect(words(page({ ...said('yes'), irisAgain: 'We found her.' }))).toContain('IRIS 5 also wrote: We found her.');
    expect(words(page({ irisAgain: 'We found her.' }))).toBe(`Page  2 ${A}`);
    expect(words(page({ irisAgain: 'We found her.' }), true)).toBe(`Page  2 ${A} Which one did you sign?`);
  });
});
