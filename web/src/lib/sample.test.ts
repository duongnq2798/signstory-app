import { describe, expect, it } from 'vitest';
import { SAMPLE, SAMPLE_BOOK_LABEL, SAMPLE_NOTE, storyVideoLabel } from './sample';
import { cleanTitle } from './book/review';
import { SAMPLE_RUN } from './sampleBook';

describe('the sample', () => {
  it('plays the story of the sample book', () => {
    expect(SAMPLE.clipUrl).toBe(SAMPLE_RUN.video.src);
  });
  it('says in every place that no person is signing', () => {
    expect(SAMPLE_BOOK_LABEL).toBe('Sample book. The signer is a computer-made avatar.');
    expect(SAMPLE_NOTE).toBe('Live translation is real. The signer is a computer-made avatar, not a person.');
  });
  it('names the video of a book after the one who signs in it', () => {
    expect(storyVideoLabel({ sample: true })).toBe('The sample signer');
    expect(storyVideoLabel({})).toBe('Your signed story');
  });
  it('has a title that a book can keep', () => {
    expect(cleanTitle(SAMPLE.title)).toEqual({ ok: true, title: SAMPLE.title });
  });
});
