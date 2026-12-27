import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { Recording } from '@/lib/capture/recorder';
import { CLIP_PAD_MS, TIME_ANCHOR_CORRECTION_MS } from '@/lib/config';
import { SAMPLE } from '@/lib/sample';
import { saveStory, tooShort, toStory } from './story';
import { EMPTY_TRANSCRIPT, type TranscriptState } from './transcript';

const recording: Recording = { blob: new Blob(['x']), mime: 'video/webm', durationMs: 60_000 };
/** What was heard: the final text with one segment per sentence, or only provisional text. */
const heard = (done: boolean, sentences = 1): TranscriptState => ({
  ...EMPTY_TRANSCRIPT, itemId: 'item_1', done,
  segments: Array.from({ length: sentences }, (_, i) => (
    { id: `seg_${i}`, startMs: 1_000 + i * 4_000, endMs: 4_000 + i * 4_000, text: `Sentence ${i + 1}.`, status: done ? 'final' : 'tentative' }
  )),
});
const base = { recording, t0: 500, slrStartAt: null, transcript: EMPTY_TRANSCRIPT, recordOnly: false, sample: false };

describe('toStory', () => {
  it('cuts the pages from the moment recognition started, not from Start', () => {
    const story = toStory({ ...base, slrStartAt: 8_500, transcript: heard(true) });
    const offsetMs = 8_000 + TIME_ANCHOR_CORRECTION_MS;
    expect(story.timing).toEqual({ offsetMs, correctionMs: TIME_ANCHOR_CORRECTION_MS });
    expect(story.drafts).toHaveLength(1);
    expect(story.drafts[0].startMs).toBe(1_000 + offsetMs - CLIP_PAD_MS);
    expect(story.live).toBe('complete');
    expect(story).not.toHaveProperty('wantsBatch');
  });
  it('makes one page per sentence of the final text, each with its own time', () => {
    const story = toStory({ ...base, slrStartAt: 8_500, transcript: heard(true, 8) });
    const offsetMs = 8_000 + TIME_ANCHOR_CORRECTION_MS;
    expect(story.drafts).toEqual(Array.from({ length: 8 }, (_, i) => ({
      irisText: `Sentence ${i + 1}.`, segmentIds: [`seg_${i}`],
      startMs: 1_000 + i * 4_000 + offsetMs - CLIP_PAD_MS, endMs: 4_000 + i * 4_000 + offsetMs + CLIP_PAD_MS,
    })));
    expect(story.live).toBe('complete');
    expect(story).not.toHaveProperty('wantsBatch');
  });
  it('makes no page from provisional text: without the final text the whole video is translated instead', () => {
    for (const transcript of [heard(false), EMPTY_TRANSCRIPT]) {
      expect(toStory({ ...base, slrStartAt: 8_500, transcript })).toMatchObject({ live: 'partial', drafts: [], wantsBatch: true });
    }
  });
  it('wants a second reading only when live translation ran to its end, also when it found no sentence', () => {
    const live = { ...base, slrStartAt: 8_500 };
    for (const sentences of [2, 0]) expect(toStory({ ...live, transcript: heard(true, sentences) }).wantsSecond).toBe(true);
    for (const other of [{ ...live, transcript: heard(false) }, { ...base, recordOnly: true }, base]) expect(toStory(other)).not.toHaveProperty('wantsSecond');
  });
  it('is complete when the final text says that nobody signed', () => {
    const story = toStory({ ...base, slrStartAt: 8_500, transcript: heard(true, 0) });
    expect(story).toMatchObject({ live: 'complete', drafts: [] });
    expect(story).not.toHaveProperty('wantsBatch');
  });
  it('asks for the whole video to be translated when the person chose to record without live translation', () => {
    const story = toStory({ ...base, recordOnly: true });
    expect(story).toMatchObject({ live: 'not_started', wantsBatch: true, drafts: [], timing: { offsetMs: 0 } });
  });
  it('spends no credit by itself when the recording only ran out after a failed start', () => {
    const story = toStory(base);
    expect(story.live).toBe('not_started');
    expect(story).not.toHaveProperty('wantsBatch');
  });
});

describe('tooShort', () => {
  it('is an empty file after a moment. After a longer story an empty file is a broken recording, and a file with a picture is a story', () => {
    const empty = { ...recording, blob: new Blob([]) };
    expect(tooShort(empty, 1_200)).toBe(true);
    expect(tooShort(empty, 20_000)).toBe(false);
    expect(tooShort(recording, 1_200)).toBe(false);
  });
});

describe('saveStory', () => {
  const mp4: Recording = { ...recording, mime: 'video/mp4' };
  it('marks the book of a sample signer, and gives it the title of the sample', async () => {
    const book = await saveStory(toStory({ ...base, recording: mp4, slrStartAt: 8_500, transcript: heard(true, 2), sample: true }));
    expect(book).toMatchObject({ sample: true, title: SAMPLE.title, source: 'live', live: 'complete' });
  });
  it('marks a book made without AI, which wants no translation', async () => {
    const book = await saveStory(toStory({ ...base, recording: mp4, noAi: true }));
    expect(book).toMatchObject({ noAi: true, live: 'not_started' });
    expect(book).not.toHaveProperty('wantsBatch');
    expect(book).not.toHaveProperty('wantsSecond');
  });
  it('leaves the mark out of a story that a person signed', async () => {
    const book = await saveStory(toStory({ ...base, recording: mp4 }));
    expect(book).not.toHaveProperty('sample');
    expect(book.title).toMatch(/^Story – /);
  });
});
