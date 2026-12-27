import { describe, expect, it } from 'vitest';
import { applyTranscript, EMPTY_TRANSCRIPT } from './transcript';
import type { TranscriptEvent } from '@/lib/signspeak/events';
import type { Segment } from '@/lib/book/types';

const s = (id: string, status: Segment['status'], text = id): Segment => ({ id, startMs: 0, endMs: 1, text, status });
const ev = (itemId: string, final: boolean, segments: Segment[], confidence: number | null = null): TranscriptEvent =>
  ({ type: 'transcript', final, itemId, text: '', segments, confidence });
/** Provisional text comes as one segment that holds the whole text so far, with a new id each time. */
const delta = (text: string) => ev('i1', false, [s(`seg of ${text}`, 'tentative', text)]);
const texts = (t: { segments: Segment[] }) => t.segments.map((x) => x.text);

describe('MOCKED: applyTranscript', () => {
  it('replaces the text with each delta instead of appending', () => {
    const a = applyTranscript(EMPTY_TRANSCRIPT, delta('My dog'), 1_000);
    const b = applyTranscript(a, delta('My dog ran away.'), 2_000);
    expect(texts(b)).toEqual(['My dog ran away.']);
    expect(b.done).toBe(false);
  });
  it('done locks the transcript; later events for the item are ignored (Review Focus 2)', () => {
    const done = applyTranscript(EMPTY_TRANSCRIPT, ev('i1', true, [s('a', 'final')], 0.7), 5_000);
    expect(done).toMatchObject({ itemId: 'i1', done: true, confidence: 0.7 });
    expect(applyTranscript(done, ev('i1', false, []), 6_000)).toBe(done);
    expect(applyTranscript(done, ev('i1', false, []), 60_000)).toBe(done);
  });
  it('counts and ignores events for a different item', () => {
    const a = applyTranscript(EMPTY_TRANSCRIPT, delta('My dog ran away.'), 1_000);
    const b = applyTranscript(a, ev('i2', false, [s('z', 'tentative')]), 2_000);
    expect(texts(b)).toEqual(['My dog ran away.']);
    expect(b.ignoredEvents).toBe(1);
  });
});

describe('MOCKED: provisional text is trusted for 30 seconds', () => {
  const atLimit = applyTranscript(EMPTY_TRANSCRIPT, delta('My dog ran away.'), 30_000);
  const late = applyTranscript(atLimit, delta('Something it made up.'), 30_001);

  it('takes a delta up to the limit', () => {
    expect(texts(atLimit)).toEqual(['My dog ran away.']);
    expect(atLimit.frozen).toBe(false);
  });
  it('changes nothing but `frozen` after that', () => {
    expect(late).toEqual({ ...atLimit, frozen: true });
    expect(applyTranscript(late, delta('Even more.'), 90_000)).toEqual(late);
    expect(applyTranscript(EMPTY_TRANSCRIPT, delta('Something it made up.'), 30_001)).toEqual({ ...EMPTY_TRANSCRIPT, frozen: true });
  });
  it('always takes the final text, and it replaces everything', () => {
    const final = [s('a', 'final', 'My dog ran away.'), s('b', 'final', 'I looked everywhere.')];
    const all = { itemId: 'i1', segments: final, done: true, confidence: 0.9, ignoredEvents: 0, frozen: false };
    expect(applyTranscript(late, ev('i1', true, final, 0.9), 163_000)).toEqual(all);
    expect(applyTranscript(EMPTY_TRANSCRIPT, ev('i1', true, final, 0.9), 163_000)).toEqual(all);
  });
  it('takes the final text under another item id too: a story has only one', () => {
    const done = applyTranscript(late, ev('i2', true, [s('a', 'final', 'My dog ran away.')], 0.9), 40_000);
    expect(done).toMatchObject({ itemId: 'i2', done: true, frozen: false, ignoredEvents: 0 });
    expect(texts(done)).toEqual(['My dog ran away.']);
  });
});
