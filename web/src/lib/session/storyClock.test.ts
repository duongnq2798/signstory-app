import { describe, expect, it } from 'vitest';
import { MAX_LIVE_WAIT_MS, MAX_RECORDING_MS, MAX_STORY_MS } from '@/lib/config';
import { clockText, limitReached, remainingMs } from './storyClock';

describe('remainingMs', () => {
  it('counts the story limit from the moment the story starts, not from Start', () => {
    expect(remainingMs({ now: 8_000, storyStartAt: 8_000, recordingStartAt: 0 })).toBe(MAX_STORY_MS);
    expect(remainingMs({ now: 28_000, storyStartAt: 8_000, recordingStartAt: 0 })).toBe(MAX_STORY_MS - 20_000);
  });
  it('lets the recording limit win after a long wait', () => {
    expect(remainingMs({ now: 280_000, storyStartAt: 120_000, recordingStartAt: 0 })).toBe(10_000);
  });
  it('is never negative', () => {
    expect(remainingMs({ now: 999_000, storyStartAt: 1_000, recordingStartAt: 0 })).toBe(0);
  });
  it('is the whole story limit while the story has not started, however long the wait', () => {
    expect(remainingMs({ now: 90_000, storyStartAt: null, recordingStartAt: 0 })).toBe(MAX_STORY_MS);
  });
});

describe('clockText', () => {
  it.each([
    [180_000, '3:00 left'],
    [160_200, '2:41 left'],
    [60_000, '1:00 left'],
    [59_001, '1:00 left'],
    [15_001, '0:16 left'],
    [15_000, 'Almost full: 0:15 left'],
    [12_000, 'Almost full: 0:12 left'],
    [1, 'Almost full: 0:01 left'],
    [0, 'Almost full: 0:00 left'],
  ])('%i ms -> %s', (ms, text) => {
    expect(clockText(ms)).toBe(text);
  });
});

describe('limitReached', () => {
  const waiting = { recordingStartAt: 0, storyStartAt: null, connecting: true };

  it('gives up on a live slot at the wait limit, counted from Start', () => {
    expect(limitReached({ ...waiting, now: MAX_LIVE_WAIT_MS - 1 })).toBeNull();
    expect(limitReached({ ...waiting, now: MAX_LIVE_WAIT_MS })).toBe('wait');
  });
  it('does not give up twice, or once the story runs', () => {
    expect(limitReached({ ...waiting, connecting: false, now: MAX_LIVE_WAIT_MS + 5_000 })).toBeNull();
    expect(limitReached({ now: MAX_LIVE_WAIT_MS + 5_000, recordingStartAt: 0, storyStartAt: 90_000, connecting: true })).toBeNull();
  });
  it('stops the story when its time is up', () => {
    const story = { recordingStartAt: 0, storyStartAt: 8_000, connecting: true };
    expect(limitReached({ ...story, now: 8_000 + MAX_STORY_MS - 1 })).toBeNull();
    expect(limitReached({ ...story, now: 8_000 + MAX_STORY_MS })).toBe('stop');
  });
  it('stops every recording before it is too long for a batch translation', () => {
    const late = { recordingStartAt: 0, storyStartAt: 200_000, connecting: false };
    expect(limitReached({ ...late, now: MAX_RECORDING_MS - 1 })).toBeNull();
    expect(limitReached({ ...late, now: MAX_RECORDING_MS })).toBe('stop');
    expect(limitReached({ recordingStartAt: 0, storyStartAt: null, connecting: false, now: MAX_RECORDING_MS })).toBe('stop');
  });
});
